/**
 * Une composition : un nom, une grille d'accords à temps, des lignes de mélodie
 * et du texte.
 *
 * Trois principes tiennent ce fichier.
 *
 * 1. **Le temps est l'unité commune.** Un accord dure des temps, une syllabe se
 *    pose sur un temps, une note de mélodie sur une subdivision de temps. Tout
 *    se mesure donc en temps depuis le début de la grille, et c'est ce qui
 *    permet aux trois couches de s'aligner à l'écran sans se mentir.
 *
 * 2. **On compose *dans* une tonalité.** Les lignes de la grille de mélodie ne
 *    sont pas les douze demi-tons mais les degrés de la gamme. Une altération
 *    ponctuelle reste possible — sans elle, les emprunts et les dominantes
 *    secondaires proposés côté accords n'auraient aucun écho dans la mélodie.
 *
 * 3. **Rien ne se perd.** Le format porte un numéro de version, et toute
 *    relecture est défensive : un JSON abîmé, une version inconnue, un type
 *    d'accord disparu ne doivent jamais faire tomber la vue. Au pire, on perd
 *    l'accord fautif — jamais la chanson.
 */
import { INSTRUMENTS } from "./instruments.ts";
import {
  chordTypeById,
  fifthsIndex,
  formatNote,
  majorScale,
  noteFromFifths,
  pitchClass,
  type ChordSize,
  type Note,
} from "./theory.ts";

/**
 * La version du format sérialisé.
 *
 * Elle existe dès la première version, et c'est tout l'intérêt : le jour où le
 * format bougera, les compositions d'hier seront reconnaissables au lieu d'être
 * lues de travers.
 */
export const FORMAT = 1;

export const DEFAULT_TEMPO = 90;
export const DEFAULT_BAR = 4;
export const DEFAULT_DIVISION = 2;

/** Les durées qu'un accord peut occuper, en temps. */
export const BEAT_CHOICES = [1, 2, 3, 4, 6, 8];

/** En combien de cases un temps se divise : la noire, la croche, la double. */
export const DIVISIONS = [1, 2, 4];

/** Les mesures qu'on propose : à quatre temps, et la valse. */
export const BARS = [3, 4];

export const TEMPO_MIN = 40;
export const TEMPO_MAX = 240;

/**
 * Huit lignes : la gamme d'une tonique à l'autre, l'octave comprise.
 *
 * Deux octaves auraient doublé le nombre de cases à dessiner — sur un téléphone,
 * c'est la moitié de l'écran pour une ligne qu'on n'écrit jamais si large. Une
 * ligne qui veut chanter plus bas ou plus haut déplace son octave ; c'est le
 * même geste, et il ne coûte rien à l'affichage.
 */
export const MELODY_ROWS = 8;

/** Les octaves qu'une ligne peut occuper : la basse en dessous, le thème au-dessus. */
export const OCTAVES = [-1, 0, 1];

/**
 * Le do central, où se pose la tonique de la ligne d'octave 0.
 *
 * Les accords sont ancrés une octave plus bas (`chordPitches` les pose entre do2
 * et si2) : une mélodie écrite ici passe donc par-dessus au lieu de se noyer
 * dedans.
 */
const MELODY_BASE = 60;

export interface Step {
  /** Une clé stable : réordonner la grille ne doit pas remélanger le rendu. */
  id: string;
  root: Note;
  typeId: string;
  /** Sa durée, en temps. */
  beats: number;
}

export interface MelodyNote {
  /** La case, en subdivisions depuis le début de la grille. */
  at: number;
  /** Le degré de la gamme : 0 la tonique, 7 son octave. */
  row: number;
  /** Une altération ponctuelle : -1 bémol, 0 rien, +1 dièse. */
  shift: number;
  /**
   * Sa durée, en cases.
   *
   * Une note valait une case, et la seule façon d'en allonger une était de
   * changer la subdivision de toute la grille — c'est-à-dire de changer aussi
   * toutes les autres. On ne pouvait donc écrire ni une blanche au milieu de
   * croches, ni la moindre note tenue : le défaut le plus limitant de
   * l'atelier.
   */
  length: number;
}

/** Le nombre de cases qu'on peut donner à une note. */
export const NOTE_LENGTHS = [1, 2, 3, 4, 6, 8, 12, 16];

/** La dernière case qu'occupe une note. */
export function noteEnd(note: MelodyNote): number {
  return note.at + Math.max(1, note.length) - 1;
}

/**
 * Pose une note dans une ligne, en écartant ce qu'elle recouvre.
 *
 * Une ligne de mélodie est **monodique** : deux notes ne peuvent pas s'y
 * superposer, et une note qu'on allonge doit donc manger celles qu'elle
 * rattrape. Sans cette règle, une note tenue passerait par-dessus les
 * suivantes et l'on entendrait un accord sur une ligne qui n'en joue pas —
 * exactement ce que la grille prétend interdire.
 */
export function putNote(notes: MelodyNote[], fresh: MelodyNote): MelodyNote[] {
  const from = fresh.at;
  const to = noteEnd(fresh);

  const kept: MelodyNote[] = [];

  for (const note of notes) {
    // Entièrement avant, ou entièrement après : rien à lui faire.
    if (noteEnd(note) < from || note.at > to) {
      kept.push(note);
      continue;
    }

    /*
     * Celle qui commence avant et déborde sur la nouvelle est **raccourcie**,
     * pas effacée : on n'a pas demandé à la supprimer, seulement à écrire
     * après elle. Le tri qui la retirait d'abord pour la retailler ensuite la
     * perdait pour de bon — elle n'était plus là quand venait la retaille.
     */
    if (note.at < from) {
      kept.push({ ...note, length: from - note.at });
      continue;
    }

    // Celle qui commence *dans* la nouvelle disparaît : on a écrit par-dessus.
  }

  return [...kept, fresh].sort((a, b) => a.at - b.at);
}

export interface Lane {
  id: string;
  /** « thème », « basse », « contrechant » — c'est l'utilisateur qui le dit. */
  name: string;
  /**
   * L'instrument qui joue cette ligne, ou rien pour suivre celui de l'app.
   *
   * C'est ce qui fait passer la grille de « une mélodie » à « un arrangement » :
   * le thème au saxophone pendant que la basse est à la guitare. Laisser le
   * champ vide n'est pas un oubli mais un choix — la ligne suit alors
   * l'instrument qu'on est en train de regarder, ce qu'on veut tant qu'on
   * n'écrit qu'à une voix.
   */
  instrumentId?: string;
  /** Le registre, en octaves autour du médian. */
  octave: number;
  /** Le volume, de 0 à 1. */
  gain: number;
  muted: boolean;
  /** Une note par case au plus : une ligne de mélodie est monodique. */
  notes: MelodyNote[];
}

/**
 * Une parole ou un repère.
 *
 * Les deux sont la même mécanique — un texte accroché à un temps — parce que
 * monter deux systèmes pour deux bandes aurait coûté deux fois le code, deux
 * fois la sérialisation et deux fois les bogues. Seul `kind` les sépare, et il
 * ne décide que de la bande où le texte s'affiche.
 */
export type TextKind = "parole" | "repere";

export interface Annotation {
  /** Le temps où le texte se pose, depuis le début de la grille. */
  at: number;
  kind: TextKind;
  text: string;
}

export interface Composition {
  version: number;
  id: string;
  name: string;
  /** La tonalité dans laquelle elle est écrite. */
  key: Note;
  /** Triades ou septièmes. */
  size: ChordSize;
  tempo: number;
  /** Le nombre de temps par mesure. */
  bar: number;
  /** En combien de cases un temps se divise, pour la mélodie. */
  division: number;
  steps: Step[];
  lanes: Lane[];
  texts: Annotation[];
}

/** Le nom d'une composition qu'on n'a pas encore nommée. Honnête, et court. */
export const UNTITLED = "Sans titre";

/**
 * Des identifiants uniques sans dépendance ni hasard visible.
 *
 * Ils ne sont fabriqués que dans des gestionnaires d'événements et des effets,
 * jamais pendant un rendu : le serveur et le premier rendu client restent donc
 * rigoureusement identiques, et l'hydratation ne bronche pas.
 */
let counter = 0;
export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}-${Date.now().toString(36)}`;
}

/** L'identifiant de la composition d'accueil, fixe pour survivre à l'hydratation. */
export const FIRST_ID = "compo-1";

export function newComposition(
  key: Note,
  name = UNTITLED,
  id = nextId("compo"),
): Composition {
  return {
    version: FORMAT,
    id,
    name,
    key,
    size: 3,
    tempo: DEFAULT_TEMPO,
    bar: DEFAULT_BAR,
    division: DEFAULT_DIVISION,
    steps: [],
    lanes: [],
    texts: [],
  };
}

export function newLane(name: string, octave = 0): Lane {
  return {
    id: nextId("ligne"),
    name,
    octave,
    gain: 0.7,
    muted: false,
    notes: [],
  };
}

export function newStep(root: Note, typeId: string, beats = 4): Step {
  return { id: nextId("pas"), root, typeId, beats };
}

/** La longueur de la grille, en temps. */
export function totalBeats(steps: Step[]): number {
  return steps.reduce((sum, step) => sum + step.beats, 0);
}

/** Le temps où commence un accord de la grille. */
export function beatOf(steps: Step[], index: number): number {
  return totalBeats(steps.slice(0, index));
}

/** L'accord qui sonne à ce temps-là — celui qui colore la mélodie. */
export function stepAt(
  steps: Step[],
  beat: number,
): { step: Step; index: number } | undefined {
  let start = 0;
  for (const [index, step] of steps.entries()) {
    if (beat >= start && beat < start + step.beats) return { step, index };
    start += step.beats;
  }
  return undefined;
}

export interface Bar {
  /** Son numéro, à partir de 1 — celui qu'on lit sur une partition. */
  number: number;
  /** Le temps où elle commence. */
  beat: number;
  /** Sa longueur réelle : un accord de huit temps déborde d'une mesure à quatre. */
  beats: number;
}

/**
 * Le découpage en mesures.
 *
 * Une mesure s'ouvre dès que la précédente est pleine, et un accord ne se coupe
 * jamais en deux : c'est lui qui décide où la barre tombe. Un accord de huit
 * temps occupe donc une « mesure » de huit temps plutôt que de se faire scier —
 * une grille d'accords se lit comme ça, pas comme une portée.
 */
export function intoBars(steps: Step[], bar: number): Bar[] {
  const width = Math.max(1, bar);
  const bars: Bar[] = [];
  let beat = 0;
  let filled = 0;

  for (const step of steps) {
    if (bars.length === 0 || filled >= width) {
      bars.push({ number: bars.length + 1, beat, beats: 0 });
      filled = 0;
    }
    const current = bars[bars.length - 1];
    current.beats += step.beats;
    filled += step.beats;
    beat += step.beats;
  }

  return bars;
}

/**
 * Décale tout ce qui vient après un temps donné.
 *
 * Insérer un accord au milieu d'une grille pousse ce qui suit. Sans ce
 * décalage, les paroles et la mélodie resteraient sur place et le morceau
 * entier se désynchroniserait d'un accord — la faute la plus pénible qu'un
 * éditeur puisse commettre, parce qu'on ne la voit qu'en écoutant.
 *
 * Déplacer un accord, en revanche, ne décale rien : le texte et la mélodie
 * appartiennent au **temps**, pas à l'accord posé dessus.
 */
export function shiftAfter(
  composition: Composition,
  beat: number,
  delta: number,
): Composition {
  if (delta === 0) return composition;
  const cells = Math.max(1, composition.division);
  const from = beat * cells;

  return {
    ...composition,
    lanes: composition.lanes.map((lane) => ({
      ...lane,
      notes: lane.notes.flatMap((note) =>
        note.at < from
          ? [note]
          : note.at + delta * cells < from
            ? []
            : [{ ...note, at: note.at + delta * cells }],
      ),
    })),
    texts: composition.texts.flatMap((text) =>
      text.at < beat
        ? [text]
        : text.at + delta < beat
          ? []
          : [{ ...text, at: text.at + delta }],
    ),
  };
}

/**
 * La note d'une ligne de la grille de mélodie, correctement orthographiée.
 *
 * L'altération ne s'accole pas au nom — sans quoi la tierce baissée de fa♯
 * majeur sortirait en « la dièse bémol ». Une altération, c'est sept quintes :
 * la♯ moins sept quintes donne la, et c'est la bonne réponse.
 */
export function rowNote(key: Note, row: number, shift = 0): Note {
  const scale = majorScale(key);
  const degree = ((row % 7) + 7) % 7;
  const note = scale[degree];
  return shift === 0 ? note : noteFromFifths(fifthsIndex(note) + shift * 7);
}

/** Le chiffrage d'une ligne : « 1 », « ♭3 », « 5 », « 8 » pour l'octave. */
export function rowFigure(row: number, shift = 0): string {
  const degree = ((row % 7) + 7) % 7;
  const octave = Math.floor(row / 7);
  const sign = shift === 0 ? "" : shift > 0 ? "♯" : "♭";
  return sign + (degree + 1 + octave * 7);
}

/**
 * La hauteur MIDI d'une case de mélodie.
 *
 * C'est la conversion qui ment le plus volontiers en silence : une erreur d'un
 * demi-ton ou d'une octave ne se voit nulle part, elle s'entend seulement. D'où
 * les tests.
 */
export function rowPitch(
  key: Note,
  row: number,
  shift = 0,
  octave = 0,
): number {
  const scale = majorScale(key);
  const degree = ((row % 7) + 7) % 7;
  const above = Math.floor(row / 7);
  const tonic = pitchClass(key);
  // L'intervalle du degré au-dessus de la tonique, ramené dans l'octave.
  const interval = (((pitchClass(scale[degree]) - tonic) % 12) + 12) % 12;
  return MELODY_BASE + tonic + 12 * (above + octave) + interval + shift;
}

/** Le libellé d'une ligne, pour la colonne de gauche : « 3 · Mi ». */
export function rowLabel(key: Note, row: number): string {
  return `${rowFigure(row)} · ${formatNote(rowNote(key, row))}`;
}

/** Tout ce qui doit sonner, situé en temps depuis le début. */
export type SoundEvent =
  | {
      kind: "accord";
      beat: number;
      beats: number;
      /** Le rang dans la grille, pour que le curseur sache où il en est. */
      index: number;
      root: Note;
      typeId: string;
    }
  | {
      kind: "note";
      beat: number;
      beats: number;
      midi: number;
      gain: number;
      /** L'instrument de la ligne, quand elle en impose un. */
      instrumentId?: string;
    };

/**
 * La partition à jouer, remise à plat.
 *
 * Les accords et les mélodies partagent la même horloge et la même unité — le
 * temps — parce que c'est la seule façon qu'ils ne dérivent pas l'un de l'autre.
 * Ce qui dépasse la fin de la grille n'est pas joué : raccourcir la grille ne
 * doit pas laisser une note sonner dans le vide, mais ne doit pas non plus
 * effacer ce que l'utilisateur avait écrit — on le garde, on ne le joue plus.
 */
export function eventsOf(composition: Composition): SoundEvent[] {
  const { steps, lanes, key, division } = composition;
  const total = totalBeats(steps);
  const events: SoundEvent[] = [];

  let beat = 0;
  steps.forEach((step, index) => {
    events.push({
      kind: "accord",
      beat,
      beats: step.beats,
      index,
      root: step.root,
      typeId: step.typeId,
    });
    beat += step.beats;
  });

  const cells = Math.max(1, division);
  for (const lane of lanes) {
    if (lane.muted || lane.gain <= 0) continue;
    for (const note of lane.notes) {
      const at = note.at / cells;
      if (at >= total) continue;
      events.push({
        kind: "note",
        beat: at,
        // Une note tenue sonne le temps qu'on lui a donné, mais jamais au-delà
        // de la fin de la grille : elle traînerait dans le vide, et la boucle
        // la ferait chevaucher son propre recommencement.
        beats: Math.min(Math.max(1, note.length), (total - at) * cells) / cells,
        midi: rowPitch(key, note.row, note.shift, lane.octave),
        gain: lane.gain,
        instrumentId: lane.instrumentId,
      });
    }
  }

  return events.sort((a, b) => a.beat - b.beat);
}

/* ------------------------------------------------------ La sérialisation */

/**
 * Relire une composition sans jamais lever d'exception.
 *
 * L'arbitrage : une composition dont l'identité est cassée (pas de tonalité
 * lisible) est refusée en bloc ; une composition dont *un* accord est illisible
 * perd cet accord et garde le reste. Perdre une chanson entière parce qu'un
 * type d'accord a changé de nom serait une punition sans rapport avec la faute.
 */
export function parseComposition(raw: unknown): Composition | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== FORMAT) return null;

  const key = asNote(raw.key);
  if (key === null) return null;

  const id = asText(raw.id) || nextId("compo");
  const name = asText(raw.name) || UNTITLED;

  return {
    version: FORMAT,
    id,
    name,
    key,
    size: raw.size === 4 ? 4 : 3,
    tempo: clamp(asNumber(raw.tempo, DEFAULT_TEMPO), TEMPO_MIN, TEMPO_MAX),
    bar: BARS.includes(asNumber(raw.bar, DEFAULT_BAR))
      ? asNumber(raw.bar, DEFAULT_BAR)
      : DEFAULT_BAR,
    division: DIVISIONS.includes(asNumber(raw.division, DEFAULT_DIVISION))
      ? asNumber(raw.division, DEFAULT_DIVISION)
      : DEFAULT_DIVISION,
    steps: asArray(raw.steps).flatMap(parseStep),
    lanes: asArray(raw.lanes).flatMap(parseLane),
    texts: asArray(raw.texts).flatMap(parseText),
  };
}

function parseStep(raw: unknown): Step[] {
  if (!isRecord(raw)) return [];
  const root = asNote(raw.root);
  const typeId = asText(raw.type);
  if (root === null || !typeId) return [];
  try {
    chordTypeById(typeId);
  } catch {
    // Un type d'accord disparu : on laisse tomber l'accord, pas la chanson.
    return [];
  }
  const beats = Math.round(asNumber(raw.beats, 4));
  if (!Number.isFinite(beats) || beats < 1 || beats > 32) return [];
  return [{ id: nextId("pas"), root, typeId, beats }];
}

function parseLane(raw: unknown): Lane[] {
  if (!isRecord(raw)) return [];
  return [
    {
      id: nextId("ligne"),
      name: asText(raw.name) || "Ligne",
      // Un instrument disparu depuis la sauvegarde ne fait pas tomber la ligne :
      // elle repasse simplement sur l'instrument courant.
      instrumentId: knownInstrument(asText(raw.instrument)),
      octave: clamp(Math.round(asNumber(raw.octave, 0)), -1, 1),
      gain: clamp(asNumber(raw.gain, 0.7), 0, 1),
      muted: raw.muted === true,
      notes: asArray(raw.notes).flatMap(parseNote),
    },
  ];
}

/**
 * Un identifiant d'instrument, s'il désigne encore quelque chose.
 *
 * Une composition sauvegardée survit aux versions de l'app : l'instrument
 * qu'elle nomme peut avoir disparu ou changé de nom. On ne garde donc que ce
 * qu'on sait jouer, et la ligne retombe sur l'instrument courant — perdre un
 * timbre est un moindre mal, perdre la mélodie serait impardonnable.
 */
function knownInstrument(id: string): string | undefined {
  return INSTRUMENTS.some((candidate) => candidate.id === id) ? id : undefined;
}

function parseNote(raw: unknown): MelodyNote[] {
  if (!isRecord(raw)) return [];
  const at = Math.round(asNumber(raw.at, -1));
  const row = Math.round(asNumber(raw.row, -1));
  if (at < 0 || row < 0 || row >= MELODY_ROWS) return [];
  return [
    {
      at,
      row,
      shift: clamp(Math.round(asNumber(raw.shift, 0)), -1, 1),
      // Une composition écrite avant que les notes aient une durée n'en porte
      // pas : elle retombe sur une case, ce qu'elle valait alors. Le champ
      // absent n'est pas une erreur, c'est une version antérieure.
      length: Math.max(1, Math.round(asNumber(raw.length, 1))),
    },
  ];
}

function parseText(raw: unknown): Annotation[] {
  if (!isRecord(raw)) return [];
  const at = Math.round(asNumber(raw.at, -1));
  const text = asText(raw.text);
  if (at < 0 || !text) return [];
  return [{ at, kind: raw.kind === "repere" ? "repere" : "parole", text }];
}

/** La forme écrite sur le disque : compacte, et sans les clés qui se recalculent. */
export function toStored(composition: Composition): unknown {
  return {
    version: FORMAT,
    id: composition.id,
    name: composition.name,
    key: composition.key,
    size: composition.size,
    tempo: composition.tempo,
    bar: composition.bar,
    division: composition.division,
    steps: composition.steps.map((step) => ({
      root: step.root,
      type: step.typeId,
      beats: step.beats,
    })),
    lanes: composition.lanes.map((lane) => ({
      name: lane.name,
      instrument: lane.instrumentId,
      octave: lane.octave,
      gain: lane.gain,
      muted: lane.muted,
      notes: lane.notes.map((note) => ({
        at: note.at,
        row: note.row,
        shift: note.shift,
        length: note.length,
      })),
    })),
    texts: composition.texts.map((text) => ({
      at: text.at,
      kind: text.kind,
      text: text.text,
    })),
  };
}

export interface Library {
  items: Composition[];
  /** La composition ouverte. */
  currentId: string | null;
}

const STORE_KEY = "harmonia:compositions";

/**
 * Ce qui a été gardé.
 *
 * Tout est enveloppé : le mode privé refuse `localStorage`, un quota plein fait
 * lever `setItem`, et un JSON tronqué fait lever `parse`. Aucun de ces trois
 * accidents ne justifie une page blanche.
 */
export function readLibrary(): Library {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return { items: [], currentId: null };
    return parseLibrary(JSON.parse(raw));
  } catch {
    return { items: [], currentId: null };
  }
}

export function parseLibrary(raw: unknown): Library {
  if (!isRecord(raw)) return { items: [], currentId: null };
  const items = asArray(raw.items).flatMap((entry) => {
    const composition = parseComposition(entry);
    return composition ? [composition] : [];
  });
  const currentId = asText(raw.currentId);
  return {
    items,
    currentId: items.some((item) => item.id === currentId) ? currentId : null,
  };
}

export function writeLibrary(library: Library): void {
  try {
    window.localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        version: FORMAT,
        currentId: library.currentId,
        items: library.items.map(toStored),
      }),
    );
  } catch {
    // Mode privé, quota plein : le travail vivra le temps de la session.
  }
}

/* ------------------------------------------------------------- Le menu fretin */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Une note relisible, ou rien : `pitchClass` lève sur tout ce qu'il ne sait pas lire. */
function asNote(value: unknown): Note | null {
  const text = asText(value);
  if (!text) return null;
  try {
    pitchClass(text);
    return text;
  } catch {
    return null;
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
