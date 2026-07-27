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
import { pitch, pitchClass, type ChordType, type Note } from "./theory.ts";

/** Le la du diapason, en numéro MIDI et en hertz. */
export const A4_PITCH = 69;
export const A4_HZ = 440;

export interface PlayOptions {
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

    const { duration = 2.2, strum = 0, gain = 1, delay = 0 } = options;

    // Un court temps d'avance : programmer une note exactement à `currentTime`
    // revient à en rogner l'attaque, le temps que le graphe se monte.
    const start = running.ctx.currentTime + delay + LEAD;

    // Six cordes ne sonnent pas six fois plus fort qu'une seule : des voix
    // indépendantes s'additionnent en *puissance*, pas en amplitude. Diviser
    // par la racine du nombre de notes garde donc un accord aussi présent
    // qu'une note isolée, là où `gain / n` l'éteignait des trois quarts. Ce qui
    // dépasse malgré tout, le limiteur du bus s'en charge.
    const peak = (gain * VOICE_LEVEL) / Math.sqrt(pitches.length);

    pitches.forEach((midi, index) => {
      voice(running, midi, start + index * strum, duration, peak, index);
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
    if (instrument.kind === "wind") {
      playArpeggio(chordPitches(root, type), options);
      return;
    }

    const [shape] =
      instrument.kind === "fretted" ? shapesFor(instrument, root, type) : [];

    if (shape) {
      playPitches(shapePitches(instrument, shape.frets), {
        strum: STRUM,
        ...options,
      });
      return;
    }

    // Un manche privé de doigté reste un manche : l'oreille attend le balayage.
    playPitches(chordPitches(root, type), {
      strum: instrument.kind === "fretted" ? STRUM : 0,
      ...options,
    });
  } catch {
    // Une fondamentale mal orthographiée ne doit pas faire tomber la vue.
  }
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

  const { duration = 2.2, gain = 1, delay = 0 } = options;
  const step = duration / pitches.length;

  pitches.forEach((midi, index) => {
    playPitches([midi], {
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
    oscillator.setPeriodicWave(running.wave);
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

let muted = readMuted();
let current: Engine | null = null;
const sounding = new Set<OscillatorNode>();

interface Engine {
  ctx: AudioContext;
  /** Le bus commun : tout y entre, rien ne va directement à la destination. */
  output: AudioNode;
  /** Le timbre, calculé une fois pour toutes. */
  wave: PeriodicWave;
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

  return { ctx, output, wave: pluckedWave(ctx) };
}

/**
 * Le timbre d'une corde pincée, en un seul oscillateur.
 *
 * Une onde nue (triangle, scie) bipe : il lui manque la répartition des
 * partiels qui fait reconnaître un instrument. On pourrait empiler un
 * oscillateur par harmonique — six cordes en feraient soixante. Une
 * `PeriodicWave` fait le même travail dans un seul nœud : on lui décrit le
 * spectre une fois, elle le rejoue à toutes les hauteurs.
 *
 * Le spectre est celui d'une corde qu'on pince : l'amplitude du partiel `n`
 * décroît en `1/n^1.5` — un peu plus brillant que le `1/n²` du modèle idéal,
 * parce qu'on attaque à l'ongle et non avec un doigt mou — et le point de
 * pincement annule les partiels qui y ont un nœud. Pincer au quart de la corde
 * éteint donc le 4e, le 8e… ; c'est ce creux régulier, plus que la brillance,
 * qui donne à l'oreille l'impression d'une corde plutôt que d'un synthétiseur.
 */
function pluckedWave(ctx: AudioContext): PeriodicWave {
  const PARTIALS = 12;
  const PLUCK = 0.25;

  // L'indice 0 est la composante continue : elle ne s'entend pas, elle décale.
  const real = new Float32Array(PARTIALS + 1);
  const imag = new Float32Array(PARTIALS + 1);

  for (let n = 1; n <= PARTIALS; n++) {
    imag[n] = Math.sin(n * Math.PI * PLUCK) / n ** 1.5;
  }

  return ctx.createPeriodicWave(real, imag);
}

/**
 * Une corde qu'on pince : trois nœuds, pas un de plus.
 *
 * L'oscillateur porte tous les partiels d'un coup, le filtre les mange à mesure
 * que le son s'éteint, l'enveloppe fait le reste. Six cordes coûtent donc
 * dix-huit nœuds, que le navigateur libère seul à la fin de la note.
 */
function voice(
  { ctx, output, wave }: Engine,
  midi: number,
  start: number,
  duration: number,
  peak: number,
  index: number,
): void {
  const hz = frequency(midi);

  const oscillator = ctx.createOscillator();
  oscillator.setPeriodicWave(wave);
  oscillator.frequency.value = hz;
  oscillator.detune.value = detuneOf(midi, index);

  /*
   * Une corde perd ses aigus en s'éteignant : les partiels hauts dissipent leur
   * énergie bien plus vite que le fondamental. C'est ce mouvement — brillant à
   * l'attaque, rond à la fin — que l'oreille reconnaît comme « une corde ». Un
   * filtre fixe, même bien réglé, sonnerait comme un orgue.
   *
   * Aucune résonance au point de coupure : un pic s'entendrait comme un
   * synthétiseur.
   */
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.7;
  tone.frequency.setValueAtTime(ceiling(ctx, hz * 9), start);
  tone.frequency.exponentialRampToValueAtTime(
    ceiling(ctx, Math.max(hz * 2, 180)),
    start + Math.min(duration, 1.4),
  );

  /*
   * L'enveloppe d'une corde n'est pas une seule pente : elle perd d'abord vite
   * — la moitié de son énergie part dans les premières fractions de seconde —
   * puis se prolonge en traînant. Deux rampes exponentielles suffisent à plier
   * la courbe à cet endroit ; une seule donnait le « boup » d'un jouet.
   */
  const level = Math.max(peak, 0.0001);
  const knee = Math.min(0.2, duration * 0.3);

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(level, start + ATTACK);
  envelope.gain.exponentialRampToValueAtTime(level * 0.35, start + knee);
  envelope.gain.exponentialRampToValueAtTime(level * 0.0008, start + duration);

  oscillator.connect(tone).connect(envelope).connect(output);
  oscillator.start(start);
  // Un chouïa après la fin de l'enveloppe : couper pile ferait un clic.
  oscillator.stop(start + duration + 0.05);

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
