/**
 * La fabrique de sons, en arithmétique pure.
 *
 * Aucun nœud Web Audio ici, aucun `window` : rien que des nombres. C'est
 * délibéré, et c'est ce qui permet de **vérifier** ce qu'on fabrique — les
 * tests rendent une note et la repassent au détecteur de hauteur de
 * l'accordeur pour s'assurer qu'elle sonne juste. Un synthétiseur faux sonne
 * comme un synthétiseur juste tant qu'on ne mesure pas.
 *
 * ## Pourquoi modéliser plutôt qu'osciller
 *
 * La première version empilait des partiels dans une `PeriodicWave` et les
 * mangeait avec un filtre. Ça donnait un son d'orgue triste : le spectre y est
 * figé, alors qu'une corde réelle ne cesse de changer de couleur pendant
 * qu'elle s'éteint, chaque partiel se dissipant à sa propre vitesse.
 *
 * Une banque d'échantillons réglerait le problème et coûterait plusieurs
 * mégaoctets — inacceptable pour une app qui doit s'installer et tourner
 * hors-ligne. Il reste la troisième voie : **simuler la corde**.
 *
 * Karplus–Strong tient en trois lignes et c'est physiquement ce qui se passe.
 * On remplit une ligne à retard de la longueur d'un aller-retour de l'onde sur
 * la corde, on l'excite d'un bruit — le coup d'ongle —, et on la reboucle sur
 * elle-même à travers un léger passe-bas. Chaque tour de boucle, l'onde perd
 * un peu de ses aigus : exactement le mouvement « brillant à l'attaque, rond à
 * la fin » qu'aucun filtre fixe ne reproduit. Le spectre entier tombe alors
 * juste tout seul, harmoniques et inharmonicités comprises, parce qu'on n'a
 * pas décrit un spectre : on a décrit une corde.
 *
 * Le coût est dérisoire — une multiplication et deux additions par échantillon.
 */

/** Le geste qui produit le son. Voir `timbreOf` dans `audio.ts`. */
export type Timbre = "pince" | "frappe" | "souffle";

export interface StringVoice {
  /** Combien de temps la note vaut la peine d'être rendue, en secondes. */
  seconds: number;
  /**
   * La brillance de la boucle, de 0 à 1. C'est la part du signal qui traverse
   * sans être filtrée : haut, la corde reste claire longtemps ; bas, elle
   * s'assombrit dès l'attaque.
   */
  bright: number;
  /** Le temps que met l'amplitude à tomber à 1/e, en secondes. */
  decay: number;
  /**
   * La douceur de l'excitation, de 0 à 1. Un ongle est un choc large bande ;
   * un marteau de piano est feutré et n'excite pas les partiels les plus hauts.
   */
  soft: number;
  /**
   * Le désaccord du second chœur, en centièmes de demi-ton.
   *
   * Un piano tend deux ou trois cordes par note, jamais exactement d'accord :
   * c'est ce très léger battement qui fait le « corps » de l'instrument, et son
   * absence s'entend immédiatement comme du synthétiseur. Zéro pour un
   * instrument à corde unique.
   */
  chorus: number;
}

export const STRING_VOICES: Record<"pince" | "frappe", StringVoice> = {
  /*
   * Une corde pincée à l'ongle : claire, et qui s'éteint vite. Le ukulélé et la
   * guitare partagent ce geste — ce qui les distingue à l'oreille tient
   * surtout à leur registre, dont le moteur n'a pas à se mêler.
   */
  pince: { seconds: 2.4, bright: 0.55, decay: 1.1, soft: 0.15, chorus: 0 },
  /*
   * Une corde frappée par un marteau feutré : plus sombre à l'attaque, mais
   * bien plus longue à mourir — le marteau transmet plus d'énergie que l'ongle
   * et n'emporte pas les aigus avec lui.
   */
  frappe: { seconds: 3.4, bright: 0.32, decay: 2.4, soft: 0.55, chorus: 2.5 },
};

/**
 * La voix propre à chaque instrument.
 *
 * Le geste ne suffit pas. Un ukulélé et une guitare se pincent tous les deux,
 * et pourtant personne ne les confond : le nylon d'un ukulélé soprano est mou
 * et sa corde est courte, elle s'éteint en moins d'une seconde ; l'acier d'une
 * guitare sur une caisse trois fois plus grande sonne clair et traîne. Tant que
 * les cinq instruments à cordes partageaient un seul réglage, **changer
 * d'instrument sur une ligne ne s'entendait pas** — le sélecteur existait et ne
 * servait à rien.
 *
 * Deux nombres suffisent à les séparer, et ce sont ceux que l'oreille écoute :
 * combien de temps la note tient, et combien elle garde d'aigus.
 */
export const INSTRUMENT_VOICES: Record<string, StringVoice> = {
  // Nylon, corde courte, petite caisse : clair à l'attaque et vite éteint.
  ukulele: { seconds: 1.8, bright: 0.5, decay: 0.7, soft: 0.24, chorus: 0 },
  "ukulele-low-g": {
    seconds: 2.0,
    bright: 0.5,
    decay: 0.8,
    soft: 0.24,
    chorus: 0,
  },
  // Le baryton est plus grand et plus grave : il tient plus longtemps.
  "ukulele-baritone": {
    seconds: 2.4,
    bright: 0.46,
    decay: 1.05,
    soft: 0.26,
    chorus: 0,
  },
  // Acier sur grande caisse : le plus brillant et le plus long des cinq.
  guitar: { seconds: 3.0, bright: 0.66, decay: 1.9, soft: 0.1, chorus: 0 },
  // Nylon comme le ukulélé, mais six cordes et un manche plus long.
  guitalele: { seconds: 2.2, bright: 0.54, decay: 1.0, soft: 0.2, chorus: 0 },
};

/**
 * La hauteur à laquelle le réglage de brillance vaut ce qui est écrit.
 *
 * En dessous, le filtre agit tel quel ; au-dessus, il s'adoucit d'autant que la
 * corde tourne vite. Deux cents hertz, c'est le grave de la voix humaine — le
 * milieu de ce que l'app joue.
 */
const PIVOT = 200;

/**
 * Le générateur pseudo-aléatoire de l'excitation.
 *
 * `Math.random` conviendrait pour le bruit, mais alors deux appels sur la même
 * note ne rendraient pas le même son, et surtout aucun test ne pourrait plus
 * rien affirmer. Un générateur à graine donne un bruit tout aussi blanc et une
 * note qui se reproduit à l'identique.
 */
function noise(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    // xorshift32 : court, sans état caché, et suffisamment blanc pour exciter
    // une corde — on ne lui demande pas de qualité cryptographique.
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

/**
 * Une corde, de son excitation à son silence.
 *
 * La justesse se joue sur la **longueur fractionnaire** de la ligne à retard.
 * Une ligne ne peut compter qu'un nombre entier d'échantillons ; à 48 kHz, un
 * la4 en demande 109,09. Arrondir coûte peu dans le grave, mais un la5 en
 * demande 54,5 : arrondir à 54 fait sonner l'instrument **seize centièmes de
 * demi-ton trop haut**, ce qui s'entend et ce que l'accordeur de l'app
 * mesurerait aussitôt. Le filtre de boucle rattrape donc la fraction manquante
 * en retardant d'autant, et c'est ce que le test vérifie sur toute la
 * tessiture.
 */
export function pluckSamples(
  hz: number,
  sampleRate: number,
  voice: StringVoice,
  seed = 1,
): Float32Array<ArrayBuffer> {
  const length = Math.max(1, Math.floor(sampleRate * voice.seconds));
  const out = new Float32Array(new ArrayBuffer(length * 4));

  render(out, hz, sampleRate, voice, seed, 1);

  // Le second chœur, très légèrement désaccordé, et deux fois moins fort : il
  // épaissit sans qu'on l'entende comme une note de plus.
  if (voice.chorus !== 0) {
    const detuned = hz * 2 ** (voice.chorus / 1200);
    render(out, detuned, sampleRate, voice, seed + 7919, 0.5);
  }

  return normalise(out);
}

function render(
  out: Float32Array,
  hz: number,
  sampleRate: number,
  voice: StringVoice,
  seed: number,
  level: number,
): void {
  const wanted = sampleRate / hz;

  /*
   * Le partage du retard entre les trois étages de la boucle.
   *
   * Ce qui décide de la hauteur, ce n'est pas la longueur de la ligne : c'est
   * le temps que met l'onde à faire le tour **complet**, filtres compris. Or un
   * passe-bas à un pôle retarde, et d'autant plus qu'il coupe bas — de
   * `(1-bright)/bright` échantillons. Le négliger paraît sans conséquence et ne
   * l'est pas : la voix pincée en perdait deux centièmes de demi-ton, ce qui ne
   * s'entend pas, mais la voix frappée, bien plus sombre, sonnait **quinze
   * centièmes trop bas** — un piano faux, et faux d'une manière qui ne
   * s'entend qu'en comparant deux instruments côte à côte.
   *
   * On retranche donc le retard du filtre avant de découper le reste entre la
   * ligne (la partie entière) et l'interpolateur (la fraction).
   */
  /*
   * La brillance dépend de la hauteur, et il le faut absolument.
   *
   * Le filtre agit une fois **par tour de boucle**, et une corde aiguë fait
   * bien plus de tours par seconde qu'une grave : à réglage égal, un la6
   * traverse le filtre huit fois plus souvent qu'un la3 et se retrouve éteint
   * avant d'avoir sonné. Mesuré sur la voix frappée, le haut du clavier tombait
   * à un dix-millième de son niveau d'attaque en un vingtième de seconde —
   * inaudible, alors que les graves tenaient trois secondes.
   *
   * On adoucit donc le filtre à mesure qu'on monte, en proportion inverse de la
   * fréquence. Les aigus restent plus courts que les graves, comme sur un vrai
   * instrument, mais ils existent.
   */
  const bright = Math.min(
    0.92,
    1 - (1 - voice.bright) * Math.min(1, PIVOT / Math.max(1, hz)),
  );

  const filterDelay = (1 - bright) / bright;
  const target = Math.max(3, wanted - filterDelay);

  // Deux échantillons de marge au moins : sous cette longueur, la boucle n'a
  // plus de quoi travailler et la note se met à siffler.
  const size = Math.max(2, Math.floor(target));
  const frac = Math.min(0.999, Math.max(0, target - size));

  const line = new Float32Array(size);
  const random = noise(seed);

  /*
   * L'excitation. Un bruit blanc pur donne un « tchac » de synthétiseur ; on le
   * lisse d'autant que le geste est doux — l'ongle claque, le marteau feutre.
   */
  let smoothed = 0;
  let sum = 0;
  for (let i = 0; i < size; i++) {
    smoothed += (random() - smoothed) * (1 - voice.soft);
    line[i] = smoothed;
    sum += smoothed;
  }

  /*
   * On retire la moyenne, et ce n'est pas un détail cosmétique.
   *
   * Un bruit court n'est jamais centré : sur cent quarante échantillons il
   * garde un décalage de quelques pour cent. Ce décalage est une composante
   * *continue*, et une continue est le seul signal qu'une boucle à retard ne
   * sait pas éliminer — le passe-bas la laisse passer intacte, tour après tour.
   * Elle ne s'entend pas (un haut-parleur ne reproduit pas du courant continu),
   * mais elle décale la forme d'onde et rend la note inanalysable : le
   * détecteur de l'accordeur mesurait jusqu'à dix pour cent de continu et
   * refusait de reconnaître certaines hauteurs. C'est le test de justesse qui
   * l'a trouvé — à l'oreille, rien n'aurait paru.
   */
  const offset = sum / size;
  for (let i = 0; i < size; i++) line[i] -= offset;

  // L'amortissement par tour de boucle : la corde fait `hz` allers-retours par
  // seconde, et doit avoir perdu tout sauf 1/e au bout de `decay`.
  const damping = Math.exp(-1 / Math.max(0.05, voice.decay * hz));

  let previous = 0;
  let lowpass = 0;
  let index = 0;

  for (let i = 0; i < out.length; i++) {
    const current = line[index];
    out[i] += current * level;

    // Le retard fractionnaire, puis le passe-bas qui mange les aigus un peu
    // plus à chaque tour. C'est ce second filtre, et lui seul, qui fait que la
    // note change de couleur en s'éteignant.
    const delayed = (1 - frac) * current + frac * previous;
    previous = current;
    lowpass += (delayed - lowpass) * bright;

    line[index] = lowpass * damping;
    index = index + 1 === size ? 0 : index + 1;
  }
}

/**
 * Ramène la note dans [-1, 1].
 *
 * L'excitation part d'un bruit dont l'amplitude dépend de la longueur de la
 * ligne : sans cette mise à l'échelle, un grave sortirait bien plus fort qu'un
 * aigu, et le mélange de l'app n'y pourrait rien — il ne peut équilibrer que ce
 * qu'on lui donne déjà équilibré.
 */
function normalise<T extends Float32Array>(samples: T): T {
  let peak = 0;
  for (const sample of samples) {
    const size = Math.abs(sample);
    if (size > peak) peak = size;
  }
  if (peak === 0) return samples;

  const scale = 1 / peak;
  for (let i = 0; i < samples.length; i++) samples[i] *= scale;
  return samples;
}
