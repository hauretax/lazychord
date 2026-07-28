/**
 * Le son.
 *
 * Aucune dépendance, aucun fichier à télécharger : les sons sont synthétisés à
 * la volée par l'API Web Audio. Une banque d'échantillons donnerait un plus
 * beau timbre, mais coûterait plusieurs mégaoctets — inacceptable pour une app
 * qui doit s'installer et tourner hors-ligne.
 *
 * Trois règles tiennent tout le fichier :
 *
 * 1. **Le contexte n'existe qu'après un geste.** Les navigateurs mobiles
 *    refusent de faire du bruit avant que l'utilisateur n'ait touché l'écran.
 *    Tout passe donc par `engine()`, qui monte le moteur à la première demande
 *    et le réveille s'il s'est endormi.
 * 2. **Le son ne doit jamais faire tomber l'app.** Comme la mesure d'audience,
 *    il s'exécute dans des gestionnaires d'événements : une exception y
 *    remonterait dans React. On avale tout, en silence — et le module doit
 *    s'importer sous Node, sans `window`, pour que les tests le lisent.
 * 3. **Tout sort par le même bus.** Une note n'est jamais branchée sur la
 *    destination : elle passe par un gain commun et un limiteur, seul endroit
 *    d'où l'on puisse tenir le niveau quand deux accords se chevauchent.
 *
 * Les hauteurs sont des numéros MIDI, comme `pitch()` dans `theory.ts` :
 * do central = 60, la du diapason = 69.
 */
import type { Instrument } from "./instruments.ts";
import { MUTED, shapesFor } from "./shapes.ts";
import {
  INSTRUMENT_VOICES,
  STRING_VOICES,
  pluckSamples,
  type Timbre,
} from "./synth.ts";
import { inversions, nearestVoicing } from "./voicing.ts";
import { pitch, pitchClass, type ChordType, type Note } from "./theory.ts";

/** Le la du diapason, en numéro MIDI et en hertz. */
export const A4_PITCH = 69;
export const A4_HZ = 440;

export type { Timbre };

/**
 * Le geste que l'instrument demande.
 *
 * Trois gestes, et non sept instruments : c'est le geste qui décide du son, pas
 * le nom sur l'étui. Une corde qu'on **pince** part fort et s'éteint ; une corde
 * qu'on **frappe** s'éteint plus lentement et plus sombre, le marteau n'ayant
 * pas l'ongle pour brillance ; une colonne d'air qu'on **souffle** ne s'éteint
 * pas du tout — elle tient tant qu'il y a du souffle, et c'est la différence
 * qui s'entend le plus nettement.
 *
 * Sans cette distinction, donner un instrument à chaque ligne de mélodie
 * n'aurait rien changé au son : trois lignes auraient sonné comme une seule.
 */
export function timbreOf(instrument: Instrument): Timbre {
  if (instrument.kind === "keyboard") return "frappe";
  if (instrument.kind === "wind") return "souffle";
  return "pince";
}

export interface PlayOptions {
  /** Le geste qui produit le son. Par défaut, une corde pincée. */
  timbre?: Timbre;
  /**
   * L'instrument dont on veut la voix, par son identifiant.
   *
   * Le geste dit comment la note naît, celui-ci dit de quoi elle est faite : un
   * ukulélé et une guitare se pincent pareil et ne sonnent pas pareil. Sans ce
   * champ, les cinq instruments à cordes rendaient un son identique et changer
   * l'instrument d'une ligne ne s'entendait pas.
   */
  voice?: string;
  /** Durée d'une note, en secondes. */
  duration?: number;
  /**
   * Le décalage entre deux cordes voisines, en secondes. 0 plaque l'accord
   * (le piano), 0.03 le gratte du grave vers l'aigu (le ukulélé).
   */
  strum?: number;
  /** Volume relatif, de 0 à 1. */
  gain?: number;
  /** Dans combien de secondes jouer. 0 = tout de suite. */
  delay?: number;
}

/** La fréquence d'une hauteur MIDI, en hertz. */
export function frequency(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_PITCH) / 12);
}

/**
 * Les hauteurs d'un accord, posées dans une octave qui sonne.
 *
 * Un accord n'est pas qu'un jeu de notes : il a un registre. Empilées telles
 * quelles depuis le do central, les septièmes basses grondent et les accords
 * aigus sifflent. On ancre donc la fondamentale autour du do grave et on
 * empile les intervalles au-dessus.
 */
export function chordPitches(root: Note, type: ChordType): number[] {
  // La fondamentale se pose entre do2 (48) et si2 (59) : le registre où un
  // accord de guitare ou de ukulélé sonne naturellement.
  const bass = 48 + pitchClass(root);
  return type.intervals.map((semitones) => bass + semitones);
}

/**
 * Les hauteurs que fait sonner un doigté, corde par corde.
 *
 * C'est ce qui distingue un accord *joué* d'un accord *théorique* : le doigté
 * dit quelle note est à la basse, laquelle est doublée, laquelle est absente.
 * Une corde étouffée ne sonne pas.
 */
export function shapePitches(
  instrument: Instrument,
  frets: number[],
): number[] {
  return frets
    .map((fret, string) =>
      fret === MUTED ? null : pitch(instrument.strings[string]) + fret,
    )
    .filter((value): value is number => value !== null);
}

/** Le son est-il coupé ? Le choix survit à la fermeture de l'app. */
export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  if (next) stopAll();
  try {
    window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    // Mode privé, quota plein, rendu serveur : tant pis, le choix ne durera
    // que la session.
  }
}

/**
 * À appeler sur le premier geste de l'utilisateur : c'est la seule occasion où
 * un navigateur mobile accepte de créer un contexte audio actif.
 */
export function unlock(): void {
  engine();
}

/** Joue des hauteurs MIDI ensemble. */
export function playPitches(
  pitches: number[],
  options: PlayOptions = {},
): void {
  try {
    const running = engine();
    if (!running || muted || pitches.length === 0) return;

    const {
      duration = 2.2,
      strum = 0,
      gain = 1,
      delay = 0,
      timbre = "pince",
      voice: colour = "",
    } = options;

    // Un court temps d'avance : programmer une note exactement à `currentTime`
    // revient à en rogner l'attaque, le temps que le graphe se monte.
    const start = running.ctx.currentTime + delay + LEAD;

    // Six cordes ne sonnent pas six fois plus fort qu'une seule : des voix
    // indépendantes s'additionnent en *puissance*, pas en amplitude. Diviser
    // par la racine du nombre de notes garde donc un accord aussi présent
    // qu'une note isolée, là où `gain / n` l'éteignait des trois quarts. Ce qui
    // dépasse malgré tout, le limiteur du bus s'en charge.
    const peak = (gain * VOICE_LEVEL) / Math.sqrt(pitches.length);

    /*
     * Un balayage négatif est un coup vers le haut : il part de la corde la
     * plus aiguë. On inverse donc l'ordre d'attaque plutôt que le signe du
     * décalage — décaler négativement programmerait les premières notes avant
     * l'instant de départ, c'est-à-dire dans le passé, où elles seraient
     * jouées toutes ensemble.
     */
    const gap = Math.abs(strum);
    const last = pitches.length - 1;

    pitches.forEach((midi, index) => {
      const rank = strum < 0 ? last - index : index;
      voice(
        running,
        midi,
        start + rank * gap,
        duration,
        peak,
        index,
        timbre,
        colour,
      );
    });
  } catch {
    // Le silence vaut mieux qu'une exception remontée dans React.
  }
}

/**
 * Un accord, sur un instrument : le niveau auquel l'app parle.
 *
 * Le choix du voicing n'appartient pas à l'appelant — c'est lui qui fait qu'un
 * accord sonne *comme il se joue*. Sur un manche, on prend le premier doigté
 * réel, avec sa vraie basse et ses cordes doublées, et on le gratte corde après
 * corde. Au clavier, il n'y a rien à gratter : on plaque les notes de l'accord.
 *
 * Un vent, lui, ne peut pas superposer deux sons. Les plaquer donnerait un
 * accord que l'instrument est physiquement incapable de produire — l'app
 * mentirait à l'oreille comme elle mentirait à l'œil en dessinant un diagramme.
 * On l'arpège donc, une note après l'autre, et chacune s'arrête avant la
 * suivante : c'est ce qu'un saxophoniste jouera vraiment.
 *
 * Quatre accords sur 936 n'ont aucun doigté valide — la base de doigtés ment
 * parfois, et `npm run shapes` écarte ce qui sonne faux. Plutôt que de rester
 * muet, on retombe alors sur les notes de la théorie : l'accord existe, même si
 * personne ne sait où poser les doigts.
 */
export function playChord(
  instrument: Instrument,
  root: Note,
  type: ChordType,
  options: PlayOptions = {},
): void {
  try {
    const timbre = timbreOf(instrument);

    if (instrument.kind === "wind") {
      playArpeggio(chordPitches(root, type), {
        timbre,
        voice: instrument.id,
        ...options,
      });
      return;
    }

    const chosen = chordVoicing(instrument, root, type, lastChord);
    lastChord = chosen;

    playPitches(chosen, {
      timbre,
      voice: instrument.id,
      /*
       * Le balayage change de sens à chaque accord. Une main ne gratte pas
       * deux fois de suite vers le bas dans une progression jouée au tempo, et
       * cette alternance est ce qui distingue un instrument d'un séquenceur —
       * elle s'entend bien avant qu'on sache la nommer.
       */
      strum: instrument.kind === "fretted" ? (downstroke ? STRUM : -STRUM) : 0,
      ...options,
    });
    downstroke = !downstroke;
  } catch {
    // Une fondamentale mal orthographiée ne doit pas faire tomber la vue.
  }
}

/**
 * Où poser l'accord, sachant d'où l'on vient.
 *
 * C'est ici que se joue l'enchaînement, et c'est du calcul pur : le même choix
 * sert à jouer la grille et à l'exporter en MIDI, qui doit sonner pareil chez
 * l'autre logiciel. Un manche propose ses vrais doigtés ; un clavier, qui n'en
 * a aucun d'imposé, propose ses renversements.
 *
 * Quatre accords sur 936 n'ont aucun doigté valide — la base ment parfois, et
 * `npm run shapes` écarte ce qui sonne faux. On retombe alors sur les notes de
 * la théorie : l'accord existe, même si personne ne sait où poser les doigts.
 */
export function chordVoicing(
  instrument: Instrument,
  root: Note,
  type: ChordType,
  previous: number[] | null = null,
): number[] {
  const candidates =
    instrument.kind === "fretted"
      ? shapesFor(instrument, root, type).map((shape) =>
          shapePitches(instrument, shape.frets),
        )
      : inversions(chordPitches(root, type));

  const usable =
    candidates.length > 0 ? candidates : [chordPitches(root, type)];
  return nearestVoicing(usable, previous);
}

/**
 * Repartir de zéro : le prochain accord ne s'enchaînera avec rien.
 *
 * À appeler quand la lecture démarre, sinon la première position d'un morceau
 * dépendrait de ce qu'on a écouté juste avant — et le même morceau ne sonnerait
 * pas deux fois pareil.
 */
export function resetChaining(): void {
  lastChord = null;
  downstroke = true;
}

/**
 * L'accord d'un instrument monophonique : une note à la fois, à la file.
 *
 * Chaque note tient la place qui lui est donnée et pas davantage — deux notes
 * qui se chevauchent feraient entendre l'intervalle, exactement ce qu'un vent
 * ne sait pas faire. La durée totale reste celle d'un accord plaqué, pour que
 * la grille de la vue Créer ne se décale pas quand on change d'instrument.
 */
export function playArpeggio(
  pitches: number[],
  options: PlayOptions = {},
): void {
  if (pitches.length === 0) return;

  const { duration = 2.2, gain = 1, delay = 0, timbre, voice } = options;
  const step = duration / pitches.length;

  pitches.forEach((midi, index) => {
    playPitches([midi], {
      timbre,
      voice,
      // Un souffle de silence entre deux notes : c'est la reprise d'archet du
      // vent, et sans elle l'arpège se remet à sonner comme un accord.
      duration: step * 0.9,
      gain,
      delay: delay + index * step,
    });
  });
}

/**
 * Un son tenu, pour l'accordeur : il faut pouvoir chanter dessus le temps
 * qu'il faut. Retourne de quoi l'arrêter.
 */
export function startTone(midi: number, gain = 0.5): () => void {
  try {
    const running = engine();
    if (!running || muted) return () => {};
    const { ctx } = running;

    const oscillator = ctx.createOscillator();
    // La même corde que partout ailleurs, mais sans le moindre désaccord : une
    // référence d'accordage doit tomber pile, et ses harmoniques riches sont ce
    // qui fait entendre les battements quand l'instrument est à côté.
    oscillator.setPeriodicWave(running.reed);
    oscillator.frequency.value = frequency(midi);

    // Un son tenu n'a pas de décroissance pour manger ses aigus : sans ce
    // filtre fixe, les partiels hauts finiraient par percer l'oreille.
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.Q.value = 0.7;
    tone.frequency.value = ceiling(ctx, frequency(midi) * 5);

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, ctx.currentTime);
    envelope.gain.linearRampToValueAtTime(gain * 0.4, ctx.currentTime + 0.05);

    oscillator.connect(tone).connect(envelope).connect(running.output);
    oscillator.start();
    sounding.add(oscillator);

    return () => {
      try {
        if (!sounding.has(oscillator)) return;
        sounding.delete(oscillator);
        // Couper net ferait claquer le haut-parleur : on descend en 80 ms.
        const end = ctx.currentTime + 0.08;
        envelope.gain.cancelScheduledValues(ctx.currentTime);
        envelope.gain.setValueAtTime(envelope.gain.value, ctx.currentTime);
        envelope.gain.linearRampToValueAtTime(0, end);
        oscillator.stop(end);
      } catch {
        // Contexte fermé entre-temps : il n'y a plus rien à arrêter.
      }
    };
  } catch {
    return () => {};
  }
}

/** Coupe tout ce qui sonne. */
export function stopAll(): void {
  for (const oscillator of sounding) {
    try {
      oscillator.stop();
    } catch {
      // Déjà arrêté.
    }
  }
  sounding.clear();
}

const MUTE_KEY = "harmonia:muet";

/**
 * Le retard d'une corde sur la précédente, en secondes.
 *
 * Le médiator ne touche pas les six cordes au même instant, et c'est tout ce
 * qui sépare un accord gratté d'un accord plaqué. Les cordes sont balayées dans
 * l'ordre du manche et non dans l'ordre des hauteurs : sur un ukulélé sol aigu,
 * la première corde sonne au-dessus de la deuxième, et c'est précisément ce
 * qu'on veut entendre.
 */
const STRUM = 0.028;

/** L'avance donnée à toute note programmée, pour ne pas rogner son attaque. */
const LEAD = 0.01;

/** Le niveau d'une voix seule, avant partage entre les cordes. */
const VOICE_LEVEL = 0.5;

/** Le temps que met une corde à atteindre son maximum : un pincement, pas un souffle. */
const ATTACK = 0.005;

/**
 * Combien de cordes rendues on garde sous la main.
 *
 * Une note de trois secondes en 48 kHz pèse un demi-mégaoctet : garder les
 * quatre-vingt-huit touches coûterait quarante mégaoctets à un téléphone. Trente-
 * deux couvrent largement une grille qui tourne en boucle, où ce sont toujours
 * les mêmes hauteurs qui reviennent.
 */
const BUFFER_CACHE = 32;

let muted = readMuted();
let current: Engine | null = null;
const sounding = new Set<AudioScheduledSourceNode>();

/** La position du dernier accord joué : le prochain s'y accrochera. */
let lastChord: number[] | null = null;
/** Le sens du prochain balayage. Une main alterne. */
let downstroke = true;

interface Engine {
  ctx: AudioContext;
  /** Le bus commun : tout y entre, rien ne va directement à la destination. */
  output: AudioNode;
  /** Le spectre de l'anche, calculé une fois pour toutes. */
  reed: PeriodicWave;
  /** Les cordes déjà rendues, par timbre et par hauteur. */
  buffers: Map<string, AudioBuffer>;
}

function readMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Le moteur, monté au premier besoin et réveillé s'il s'est endormi.
 *
 * Un contexte audio est une ressource lourde et unique : on n'en crée qu'un, et
 * il vit jusqu'à la fermeture de l'onglet.
 */
function engine(): Engine | null {
  if (typeof window === "undefined") return null;
  try {
    current ??= build();
    // iOS suspend son contexte dès que l'app passe en arrière-plan. Le réveil
    // est asynchrone, mais ce qui est programmé pendant ce temps sortira quand
    // même : le temps du contexte est gelé, pas perdu.
    if (current && current.ctx.state === "suspended") void current.ctx.resume();
    return current;
  } catch {
    return null;
  }
}

function build(): Engine | null {
  // Safari a longtemps préfixé la classe, et l'app est faite pour être
  // installée sur un iPhone.
  const Constructor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Constructor) return null;

  const ctx = new Constructor();

  /*
   * Le bus de sortie.
   *
   * Sans lui, chaque note irait droit à la destination et l'app n'aurait aucun
   * endroit où tenir le niveau : deux accords qui se chevauchent, et la somme
   * dépasse 1 — le navigateur écrête, ça crachote. Le limiteur travaille sur le
   * *total* ; il ne s'entend pas tant qu'on reste sage, et rattrape les
   * empilements. Son coude large lui évite de « pomper » sur chaque attaque.
   */
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 24;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.25;

  const output = ctx.createGain();
  output.gain.value = 0.85;
  output.connect(limiter).connect(ctx.destination);

  // Sans ce réveil, la première note du retour au premier plan resterait
  // muette : iOS ne rend pas le contexte de lui-même.
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        try {
          void ctx.resume();
        } catch {
          // Contexte fermé : rien à réveiller.
        }
      }
    });
  }

  return { ctx, output, reed: reedWave(ctx), buffers: new Map() };
}

/**
 * Le spectre d'une anche, pour la voix soufflée et pour le diapason.
 *
 * Une anche battante ferme et rouvre le bec : elle produit donc une onde
 * proche du carré, riche en partiels impairs. C'est ce déséquilibre entre
 * pairs et impairs qui fait qu'on entend « un vent » et non « une corde »,
 * avant même l'enveloppe.
 */
function reedWave(ctx: AudioContext): PeriodicWave {
  const PARTIALS = 16;
  const real = new Float32Array(PARTIALS + 1);
  const imag = new Float32Array(PARTIALS + 1);

  for (let n = 1; n <= PARTIALS; n++) {
    // Les impairs dominent, les pairs restent présents : un saxophone est
    // conique, il n'éteint pas ses partiels pairs comme le fait la clarinette.
    const odd = n % 2 === 1;
    imag[n] = (odd ? 1 : 0.45) / n ** 1.15;
  }

  return ctx.createPeriodicWave(real, imag);
}

/**
 * Une note : une corde simulée, ou une colonne d'air.
 *
 * Les deux gestes ne se fabriquent pas du tout pareil, et c'est normal. Une
 * corde est **rendue d'avance** — l'algorithme de Karplus–Strong produit ses
 * échantillons plus vite que le temps réel, et le résultat se joue comme un
 * échantillon, en un seul nœud. Un souffle, lui, n'a pas de fin prévisible et
 * ne s'éteint pas tout seul : il se monte en nœuds vivants, avec une vraie
 * tenue entre l'attaque et le relâchement.
 */
function voice(
  running: Engine,
  midi: number,
  start: number,
  duration: number,
  peak: number,
  index: number,
  timbre: Timbre,
  colour: string,
): void {
  if (timbre === "souffle") {
    blown(running, midi, start, duration, peak);
    return;
  }
  plucked(running, midi, start, duration, peak, index, timbre, colour);
}

/**
 * Une corde, rendue puis jouée.
 *
 * Le rendu coûte une poignée de millisecondes ; le cache évite de le refaire à
 * chaque tour de boucle, où ce sont sans cesse les mêmes hauteurs. Il est borné
 * — une note de trois secondes en 48 kHz pèse un demi-mégaoctet, et garder les
 * quatre-vingt-huit touches en mémoire sur un téléphone n'aurait pas de sens.
 */
function plucked(
  { ctx, output, buffers }: Engine,
  midi: number,
  start: number,
  duration: number,
  peak: number,
  index: number,
  timbre: "pince" | "frappe",
  colour: string,
): void {
  // La voix de l'instrument s'il en a une, sinon celle du geste. Un instrument
  // inconnu — une ligne sauvegardée avant qu'il n'existe — sonne donc comme
  // une corde ordinaire plutôt que de rester muet.
  const shape = INSTRUMENT_VOICES[colour] ?? STRING_VOICES[timbre];

  // La couleur fait partie de la clé : sans elle, la première note d'un
  // ukulélé resterait en cache et la guitare rejouerait le ukulélé.
  const key = `${colour || timbre}:${midi}`;
  let buffer = buffers.get(key);

  if (!buffer) {
    const samples = pluckSamples(
      // Le léger désaccord se fabrique ici, dans la corde elle-même, et non
      // sur un `detune` de lecture : c'est la corde qui est mal accordée.
      frequency(midi) * 2 ** (detuneOf(midi, index) / 1200),
      ctx.sampleRate,
      shape,
      midi * 2654435761,
    );
    buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);

    // Le cache est borné : au-delà, on jette la plus ancienne entrée. Une Map
    // conserve l'ordre d'insertion, la première clé est donc la plus vieille.
    if (buffers.size >= BUFFER_CACHE) {
      const oldest = buffers.keys().next().value;
      if (oldest !== undefined) buffers.delete(oldest);
    }
    buffers.set(key, buffer);
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  /*
   * L'enveloppe ne façonne plus le son — la corde s'en charge toute seule. Elle
   * ne sert plus qu'à deux choses : poser le niveau, et **étouffer** la note
   * quand la suivante arrive. C'est le geste de la main qui se pose sur les
   * cordes, et sans lui une grille jouée en boucle finirait en bouillie, chaque
   * accord continuant de sonner sous les trois suivants.
   */
  const level = Math.max(peak, 0.0001);
  const damp = Math.min(0.14, duration * 0.25);

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(level, start);
  envelope.gain.setValueAtTime(level, start + duration - damp);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  source.connect(envelope).connect(output);
  source.start(start);
  source.stop(start + duration + 0.02);

  sounding.add(source);
  source.onended = () => sounding.delete(source);
}

/**
 * Une colonne d'air : elle tient, elle ne s'éteint pas.
 *
 * C'est là toute la différence avec une corde, et elle s'entend immédiatement.
 * L'enveloppe a donc une vraie tenue, et l'attaque est plus lente — un souffle
 * met le temps d'une consonne à s'établir, là où un ongle claque en cinq
 * millisecondes.
 *
 * Le vibrato n'arrive qu'après coup, comme chez un instrumentiste : personne ne
 * fait vibrer une croche, et un vibrato immédiat sonne électronique.
 */
function blown(
  { ctx, output, reed }: Engine,
  midi: number,
  start: number,
  duration: number,
  peak: number,
): void {
  const hz = frequency(midi);

  const oscillator = ctx.createOscillator();
  oscillator.setPeriodicWave(reed);
  oscillator.frequency.value = hz;

  // Le vibrato, retardé et discret : cinq hertz, un tiers de demi-ton au plus.
  const vibrato = ctx.createOscillator();
  vibrato.frequency.value = 5.2;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, start);
  depth.gain.linearRampToValueAtTime(0, start + Math.min(0.28, duration * 0.5));
  depth.gain.linearRampToValueAtTime(11, start + Math.min(0.75, duration));
  vibrato.connect(depth).connect(oscillator.detune);

  /*
   * Le corps de l'instrument. Un saxophone a une résonance marquée autour du
   * kilohertz — c'est elle qui lui donne son « nasillard » reconnaissable, et
   * un simple passe-bas ne la produit pas.
   */
  const body = ctx.createBiquadFilter();
  body.type = "peaking";
  body.frequency.value = 1050;
  body.Q.value = 1.1;
  body.gain.value = 7;

  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.6;
  tone.frequency.value = ceiling(ctx, Math.max(hz * 7, 2200));

  const level = Math.max(peak, 0.0001);
  const attack = Math.min(0.06, duration * 0.25);
  const release = Math.min(0.12, duration * 0.3);

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(level, start + attack);
  envelope.gain.setValueAtTime(level, start + duration - release);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  oscillator.connect(body).connect(tone).connect(envelope).connect(output);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
  vibrato.start(start);
  vibrato.stop(start + duration + 0.02);

  sounding.add(oscillator);
  oscillator.onended = () => sounding.delete(oscillator);
}

/**
 * Le petit écart d'accordage d'une corde, en cents.
 *
 * Aucun instrument n'est parfaitement juste, et c'est ce qui le rend vivant :
 * deux cordes à quelques cents l'une de l'autre battent doucement au lieu de se
 * fondre en un seul son électronique. Le cas qui le montre le mieux est le Do
 * de guitare, qui double son mi : sans écart, les deux cordes se verrouilleraient
 * en phase et l'accord perdrait son épaisseur.
 *
 * L'écart est calculé, non tiré au sort : une note doit garder le même défaut
 * d'une fois sur l'autre. C'est un instrument mal accordé, pas un tremblement.
 */
function detuneOf(midi: number, index: number): number {
  return (((midi * 7 + index * 5) % 9) - 4) * 1.5;
}

/** Rien ne sert de viser au-dessus de Nyquist : le filtre n'y ferait plus rien. */
function ceiling(ctx: AudioContext, hz: number): number {
  return Math.min(hz, ctx.sampleRate / 2.2, 12000);
}
