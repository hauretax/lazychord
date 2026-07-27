/**
 * Trouver la hauteur d'une note dans ce qu'entend le micro.
 *
 * Par **autocorrélation**, sur le signal temporel, et non par transformée de
 * Fourier. Une FFT de 2048 points à 44 100 Hz range ses raies tous les 21
 * hertz : entre le mi grave de la guitare (82,41 Hz) et le fa d'à côté (87,31
 * Hz) il n'y a même pas une case. C'est inutilisable pour accorder, où l'on
 * joue au cent près — un cent, à cette hauteur, vaut cinq centièmes de hertz.
 * L'autocorrélation, elle, mesure une *période* : elle se lit aussi finement
 * qu'on veut, en interpolant entre deux échantillons.
 *
 * Rien ici ne touche au DOM, à React ni au Web Audio. C'est ce qui permet de
 * fabriquer des signaux et de vérifier les réponses (`pitch-detect.test.ts`) —
 * un accordeur qu'on ne peut pas tester est un accordeur auquel on ne peut pas
 * se fier.
 */

/**
 * Le niveau sous lequel il n'y a rien à écouter.
 *
 * Une pièce silencieuse tourne autour de 0,002 ; une corde grattée à trente
 * centimètres du téléphone dépasse 0,05. Sans ce seuil, l'aiguille passerait
 * son temps à commenter le ronflement du frigo.
 */
export const MIN_LEVEL = 0.01;

/**
 * La clarté : à quel point le signal se ressemble à lui-même après une période.
 *
 * Une corde qui sonne monte au-dessus de 0,9. Un bruit de fond, un raclement de
 * chaise, une voix dans la pièce plafonnent bien plus bas. En dessous, on
 * préfère n'afficher **rien** plutôt qu'une note inventée : un accordeur qui se
 * tait est honnête, un accordeur qui devine fait détendre une corde juste.
 */
export const MIN_CLARITY = 0.6;

/**
 * Le piège de l'autocorrélation : elle répond tout aussi bien à la moitié de la
 * fréquence. Un son périodique se ressemble après une période, mais tout autant
 * après deux — et une corde pincée, riche en harmoniques, fait souvent culminer
 * la seconde bosse au-dessus de la première. On tomberait une octave trop bas,
 * et l'accordeur ferait détendre une corde déjà juste.
 *
 * La parade (méthode McLeod) : ne pas retenir la bosse la plus haute, mais la
 * **première** qui l'approche — la période la plus courte qui explique le
 * signal. C'est la définition même de la fondamentale.
 */
const OCTAVE_GUARD = 0.9;

export interface DetectOptions {
  /** Sous cette hauteur, c'est du grondement : aucune corde ne descend là. */
  minHz?: number;
  /** Au-dessus, c'est un harmonique ou un sifflement, pas une corde à vide. */
  maxHz?: number;
  minLevel?: number;
  minClarity?: number;
}

/** Le niveau efficace du signal : la moyenne quadratique des échantillons. */
export function level(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/**
 * La hauteur jouée, en hertz — ou `null` s'il n'y a rien de net à entendre.
 *
 * Le refus est un résultat, pas un échec : mieux vaut une jauge vide qu'une
 * aiguille qui commente le silence.
 */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
  options: DetectOptions = {},
): number | null {
  const {
    minHz = 65,
    maxHz = 1200,
    minLevel = MIN_LEVEL,
    minClarity = MIN_CLARITY,
  } = options;

  const size = samples.length;
  if (size < 256 || !(sampleRate > 0)) return null;
  if (level(samples) < minLevel) return null;

  // Le décalage ne dépasse jamais la moitié de la fenêtre : au-delà, les deux
  // copies du signal ne se chevauchent plus assez pour qu'on puisse les
  // comparer, et la mesure devient un tirage au sort.
  const maxLag = Math.min(size >> 1, Math.ceil(sampleRate / minHz));
  if (maxLag < 8) return null;

  const curve = normalized(samples, maxLag);
  const peak = choosePeak(curve, maxLag, minClarity);
  if (peak === null) return null;

  // L'ambitus se vérifie sur la réponse, jamais en bornant la recherche : à
  // écarter d'avance les décalages trop courts, on laisserait un sifflement à
  // 2 000 Hz se faire passer pour un son à 1 000, dont il est le premier
  // multiple visible. On cherche la vraie période, puis on juge.
  const hz = sampleRate / peak;
  return hz >= minHz && hz <= maxHz ? hz : null;
}

/** L'écart entre deux hauteurs, en cents — cent cents par demi-ton. */
export function centsBetween(hz: number, reference: number): number {
  return 1200 * Math.log2(hz / reference);
}

export interface Reading {
  /** Le rang de la corde visée, dans l'ordre du diagramme. */
  index: number;
  /** L'écart à cette corde : négatif si l'on est trop bas. */
  cents: number;
}

/**
 * La corde qu'on est en train d'accorder, parmi celles de l'instrument.
 *
 * Le choix se fait **en cents**, jamais en hertz. En hertz, le mi grave de la
 * guitare (82 Hz) et le la d'à côté (110 Hz) sont séparés de 28 unités quand le
 * si et le mi aigu du haut du manche en comptent 82 : la corde la plus grave
 * ramasserait tout. L'oreille, elle, entend des rapports — cinq demi-tons
 * restent cinq demi-tons, en haut comme en bas.
 *
 * Les `targets` sont dans l'ordre du diagramme, pas dans celui des hauteurs :
 * le ukulélé sol aigu a sa corde la plus haute tout à gauche.
 */
export function nearestTarget(hz: number, targets: number[]): Reading | null {
  if (!(hz > 0)) return null;

  let best: Reading | null = null;
  for (let index = 0; index < targets.length; index++) {
    if (!(targets[index] > 0)) continue;
    const cents = centsBetween(hz, targets[index]);
    if (best === null || Math.abs(cents) < Math.abs(best.cents)) {
      best = { index, cents };
    }
  }
  return best;
}

/**
 * La médiane des dernières mesures.
 *
 * C'est le lissage qui convient à un accordeur. Une moyenne se laisse tirer par
 * la mesure aberrante — une seule détection à l'octave, et l'aiguille part à
 * l'autre bout de la jauge ; la médiane, elle, l'ignore purement et simplement,
 * sans pour autant retarder l'affichage quand la corde monte vraiment.
 */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * La fonction de différence normalisée : pour chaque décalage, à quel point le
 * signal se superpose à lui-même, de −1 à 1.
 *
 * La normalisation par l'énergie des deux tronçons comparés est ce qui rend le
 * résultat lisible : sans elle, la corrélation décroît mécaniquement avec le
 * décalage (il reste moins d'échantillons à additionner) et l'on ne saurait
 * jamais si une bosse est basse parce que le son est trouble ou simplement
 * parce qu'elle est loin.
 */
function normalized(samples: Float32Array, maxLag: number): Float32Array {
  const size = samples.length;
  const curve = new Float32Array(maxLag + 1);

  for (let lag = 0; lag <= maxLag; lag++) {
    let correlation = 0;
    let energy = 0;
    for (let i = 0; i < size - lag; i++) {
      const here = samples[i];
      const there = samples[i + lag];
      correlation += here * there;
      energy += here * here + there * there;
    }
    curve[lag] = energy > 0 ? (2 * correlation) / energy : 0;
  }

  return curve;
}

/**
 * La période, en échantillons — fractionnaire, car la vraie période tombe
 * presque toujours entre deux échantillons.
 */
function choosePeak(
  curve: Float32Array,
  maxLag: number,
  minClarity: number,
): number | null {
  // La courbe part de 1 au décalage zéro et redescend : cette première pente
  // n'est pas une bosse, on attend qu'elle ait coupé l'axe pour commencer.
  let lag = 0;
  while (lag <= maxLag && curve[lag] > 0) lag++;

  const peaks: number[] = [];
  for (; lag <= maxLag; lag++) {
    if (curve[lag] <= 0) continue;
    let summit = lag;
    while (lag + 1 <= maxLag && curve[lag + 1] > 0) {
      lag++;
      if (curve[lag] > curve[summit]) summit = lag;
    }
    peaks.push(summit);
  }

  if (peaks.length === 0) return null;

  let highest = peaks[0];
  for (const candidate of peaks) {
    if (curve[candidate] > curve[highest]) highest = candidate;
  }
  if (curve[highest] < minClarity) return null;

  const floor = curve[highest] * OCTAVE_GUARD;
  const chosen =
    peaks.find((candidate) => curve[candidate] >= floor) ?? highest;
  return refine(curve, chosen);
}

/**
 * Le sommet exact d'une bosse, par la parabole qui passe par ses trois points.
 *
 * Sans cette interpolation, la précision serait celle de l'échantillonnage : à
 * 440 Hz et 44 100 Hz par seconde, une période fait 100,2 échantillons, et
 * arrondir à 100 se paie de quatre cents d'erreur. Un accordeur qui se trompe de
 * quatre cents ne sert à rien — on entend les battements bien avant.
 */
function refine(curve: Float32Array, summit: number): number {
  if (summit <= 0 || summit >= curve.length - 1) return summit;
  const before = curve[summit - 1];
  const here = curve[summit];
  const after = curve[summit + 1];
  const curvature = before - 2 * here + after;
  if (curvature === 0) return summit;
  return summit + (0.5 * (before - after)) / curvature;
}
