/**
 * Le MIDI : sortir d'ici, et y revenir.
 *
 * Une composition sauvegardée dans le navigateur n'appartient qu'à ce
 * navigateur. Le MIDI est la seule langue que parlent tous les logiciels de
 * musique, et c'est ce qui empêche cette app d'être un cul-de-sac : ce qu'on y
 * écrit doit pouvoir continuer ailleurs.
 *
 * Tout est écrit à la main, sans dépendance. Le format tient en peu de choses :
 * un en-tête, des pistes, et dans chaque piste des évènements précédés du temps
 * écoulé depuis le précédent. Les durées s'écrivent en « quantité de longueur
 * variable » — sept bits utiles par octet, le huitième disant s'il en reste.
 *
 * ## Ce que le MIDI ne sait pas dire
 *
 * Il ne connaît ni les paroles au sens de l'app, ni les chiffrages de degrés,
 * ni la tonalité dans laquelle on a pensé le morceau. Un aller-retour par le
 * MIDI **perd** donc une partie du travail, et c'est pour ça que la sauvegarde
 * locale existe à côté : le MIDI est fait pour aller ailleurs, pas pour
 * remplacer le fichier de projet. L'app le dit à l'utilisateur au lieu de le
 * laisser le découvrir.
 */
import {
  DEFAULT_TEMPO,
  MELODY_ROWS,
  OCTAVES,
  TEMPO_MAX,
  TEMPO_MIN,
  eventsOf,
  newLane,
  rowPitch,
  totalBeats,
  type Composition,
  type Lane,
  type MelodyNote,
} from "./composition.ts";
import { chordVoicing } from "./audio.ts";
import { instrumentById, type Instrument } from "./instruments.ts";
import { chordTypeById } from "./theory.ts";

/** La résolution : combien de pas MIDI vaut une noire. */
const TICKS = 480;

/**
 * Le programme General MIDI de chaque instrument de l'app.
 *
 * Ces numéros ne changent rien à ce qu'on entend ici — l'app a son propre
 * moteur — mais ils décident du son que trouvera le logiciel d'en face. Une
 * piste sans programme y tomberait sur un piano par défaut, et un arrangement
 * pour saxophone arriverait entièrement au piano.
 */
const PROGRAMS: Record<string, number> = {
  ukulele: 24, // guitare à cordes nylon : le plus proche d'un ukulélé en GM
  "ukulele-low-g": 24,
  "ukulele-baritone": 24,
  guitar: 25, // guitare à cordes acier
  guitalele: 24,
  piano: 0, // piano à queue
  "sax-alto": 65, // saxophone alto — le GM le nomme, lui
};

function programOf(instrument: Instrument): number {
  return PROGRAMS[instrument.id] ?? 0;
}

/**
 * Un texte que tout lecteur de MIDI saura afficher.
 *
 * Le format ne déclare aucun encodage : hors de l'ASCII, chaque logiciel
 * devine, et devine mal. Une app française y perdrait tous ses accents — une
 * ligne nommée « thème » revenait « th?me ». On enlève donc l'accent plutôt que
 * la lettre : « theme » se lit, « th?me » non.
 */
function ascii(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "AE");
}

/* ------------------------------------------------------------- L'écriture */

/** Un octet, ou une suite d'octets, en cours d'écriture. */
class Bytes {
  private readonly data: number[] = [];

  push(...values: number[]): this {
    this.data.push(...values);
    return this;
  }

  text(value: string): this {
    for (const char of ascii(value)) {
      const code = char.codePointAt(0) ?? 63;
      this.data.push(code < 128 ? code : 63);
    }
    return this;
  }

  /**
   * Une quantité de longueur variable : sept bits par octet, le huitième
   * indiquant qu'il en reste. C'est ce qui permet à un délai d'un pas de tenir
   * sur un octet là où une mesure entière en demande deux.
   */
  variable(value: number): this {
    const size = Math.max(0, Math.round(value));
    const stack = [size & 0x7f];
    let rest = size >> 7;
    while (rest > 0) {
      stack.unshift((rest & 0x7f) | 0x80);
      rest >>= 7;
    }
    return this.push(...stack);
  }

  big(value: number, width: number): this {
    for (let i = width - 1; i >= 0; i--) this.push((value >> (i * 8)) & 0xff);
    return this;
  }

  get bytes(): number[] {
    return this.data;
  }
}

interface Moment {
  tick: number;
  /** 0x90 note allumée, 0x80 note éteinte. */
  status: number;
  midi: number;
  velocity: number;
}

function track(name: string, program: number, moments: Moment[]): number[] {
  const body = new Bytes();

  // Le nom de la piste : c'est ce que l'autre logiciel affichera à gauche.
  const label = new Bytes().text(name).bytes;
  body
    .variable(0)
    .push(0xff, 0x03)
    .variable(label.length)
    .push(...label);
  body.variable(0).push(0xc0, program & 0x7f);

  const ordered = [...moments].sort(
    (a, b) => a.tick - b.tick || a.status - b.status,
  );

  let previous = 0;
  for (const moment of ordered) {
    body.variable(moment.tick - previous);
    body.push(moment.status, moment.midi & 0x7f, moment.velocity & 0x7f);
    previous = moment.tick;
  }

  body.variable(0).push(0xff, 0x2f, 0x00);

  return new Bytes()
    .text("MTrk")
    .big(body.bytes.length, 4)
    .push(...body.bytes).bytes;
}

/**
 * La composition, en fichier MIDI.
 *
 * Une piste par ligne de mélodie, une pour les accords, et une piste zéro qui
 * ne porte que le tempo et la mesure — c'est la convention du format 1, et
 * c'est ce que les logiciels attendent pour retrouver le tempo sans fouiller.
 */
export function toMidi(
  composition: Composition,
  fallback: Instrument,
): Uint8Array {
  const perBeat = TICKS;
  const microseconds = Math.round(60000000 / composition.tempo);

  const meta = new Bytes();
  meta
    .variable(0)
    .push(0xff, 0x51, 0x03)
    .big(microseconds, 3)
    .variable(0)
    .push(0xff, 0x58, 0x04, composition.bar, 2, 24, 8)
    .variable(0)
    .push(0xff, 0x2f, 0x00);

  const tempoTrack = new Bytes()
    .text("MTrk")
    .big(meta.bytes.length, 4)
    .push(...meta.bytes).bytes;

  const events = eventsOf(composition);
  const tracks: number[][] = [tempoTrack];

  // Les accords, sur l'instrument que l'app affiche : c'est lui qui les joue.
  // On garde la même conduite des voix qu'à la lecture, sinon le fichier
  // exporté ne sonnerait pas comme ce qu'on vient d'écouter.
  const chords: Moment[] = [];
  let previous: number[] | null = null;

  for (const event of events) {
    if (event.kind !== "accord") continue;
    const voicing = chordVoicing(
      fallback,
      event.root,
      chordTypeById(event.typeId),
      previous,
    );
    previous = voicing;

    for (const midi of voicing) {
      chords.push({
        tick: Math.round(event.beat * perBeat),
        status: 0x90,
        midi,
        velocity: 78,
      });
      chords.push({
        tick: Math.round((event.beat + event.beats) * perBeat),
        status: 0x80,
        midi,
        velocity: 0,
      });
    }
  }
  if (chords.length > 0) {
    tracks.push(track("Accords", programOf(fallback), chords));
  }

  for (const lane of composition.lanes) {
    // Une ligne muette s'exporte quand même : le fichier est le travail, pas
    // ce qu'on écoutait à l'instant. C'est dans l'autre logiciel qu'on
    // décidera de la couper.
    const own = laneMoments(composition, lane, perBeat);
    if (own.length === 0) continue;

    const instrument = lane.instrumentId
      ? instrumentById(lane.instrumentId)
      : fallback;
    tracks.push(track(lane.name || "Ligne", programOf(instrument), own));
  }

  const header = new Bytes()
    .text("MThd")
    .big(6, 4)
    .big(1, 2)
    .big(tracks.length, 2)
    .big(TICKS, 2).bytes;

  return Uint8Array.from([...header, ...tracks.flat()]);
}

function laneMoments(
  composition: Composition,
  lane: Lane,
  perBeat: number,
): Moment[] {
  const cells = Math.max(1, composition.division);
  const total = totalBeats(composition.steps);
  const moments: Moment[] = [];

  for (const note of lane.notes) {
    const beat = note.at / cells;
    if (beat >= total) continue;
    const midi = rowPitch(composition.key, note.row, note.shift, lane.octave);
    moments.push({
      tick: Math.round(beat * perBeat),
      status: 0x90,
      midi,
      velocity: Math.max(1, Math.round(lane.gain * 100)),
    });
    moments.push({
      // La durée écrite, et non une case : c'est tout l'intérêt d'avoir donné
      // une longueur aux notes, et un logiciel de musique la lira telle quelle.
      tick: Math.round((beat + Math.max(1, note.length) / cells) * perBeat),
      status: 0x80,
      midi,
      velocity: 0,
    });
  }

  return moments;
}

/* ------------------------------------------------------------- La lecture */

export interface MidiTrack {
  name: string;
  notes: { tick: number; midi: number; length: number }[];
}

export interface MidiFile {
  /** Les pas par noire, tels que le fichier les déclare. */
  ticks: number;
  tempo: number;
  tracks: MidiTrack[];
}

/**
 * Lire un fichier MIDI sans jamais lever d'exception.
 *
 * Un fichier abîmé, tronqué, ou qui n'est pas du MIDI du tout : on rend `null`
 * et l'app le dit. C'est la même règle que pour la relecture d'une composition
 * — un fichier illisible ne doit pas emporter le travail en cours.
 */
export function parseMidi(data: Uint8Array): MidiFile | null {
  try {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.byteLength < 14) return null;
    if (read(data, 0, 4) !== "MThd") return null;

    const division = view.getUint16(12);
    // Le bit de poids fort marque un découpage en images par seconde, que
    // l'app ne sait pas relire — et qu'aucun éditeur grand public ne produit.
    if ((division & 0x8000) !== 0) return null;
    const ticks = division || TICKS;

    let tempo = DEFAULT_TEMPO;
    const tracks: MidiTrack[] = [];
    let at = 8 + view.getUint32(4);

    while (at + 8 <= data.byteLength) {
      const kind = read(data, at, 4);
      const size = view.getUint32(at + 4);
      const start = at + 8;
      const end = Math.min(data.byteLength, start + size);
      at = start + size;

      if (kind !== "MTrk") continue;

      const parsed = readTrack(data, view, start, end);
      if (parsed.tempo) tempo = parsed.tempo;
      if (parsed.track.notes.length > 0) tracks.push(parsed.track);
    }

    if (tracks.length === 0) return null;
    return { ticks, tempo: clampTempo(tempo), tracks };
  } catch {
    return null;
  }
}

function readTrack(
  data: Uint8Array,
  view: DataView,
  start: number,
  end: number,
): { track: MidiTrack; tempo: number | null } {
  const notes: MidiTrack["notes"] = [];
  const open = new Map<number, number>();
  let name = "";
  let tempo: number | null = null;
  let tick = 0;
  let at = start;
  let status = 0;

  while (at < end) {
    const delta = readVariable(data, at, end);
    at = delta.next;
    tick += delta.value;
    if (at >= end) break;

    let byte = data[at];
    if (byte & 0x80) {
      status = byte;
      at++;
    }
    // Sinon c'est un « running status » : l'octet de commande est sous-entendu,
    // c'est celui du message précédent. Le format l'autorise partout, et les
    // fichiers réels s'en servent abondamment pour tenir en place.

    if (status === 0xff) {
      const type = data[at++];
      const size = readVariable(data, at, end);
      at = size.next;
      if (type === 0x51 && size.value === 3) {
        const micro = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
        if (micro > 0) tempo = Math.round(60000000 / micro);
      }
      if (type === 0x03) name = read(data, at, size.value);
      at += size.value;
      continue;
    }

    if (status === 0xf0 || status === 0xf7) {
      const size = readVariable(data, at, end);
      at = size.next + size.value;
      continue;
    }

    const command = status & 0xf0;
    if (command === 0x90 || command === 0x80) {
      const midi = data[at++];
      const velocity = data[at++];
      // Une note allumée à vélocité nulle est une note éteinte : c'est
      // l'astuce qui permet le running status sur une suite de notes.
      if (command === 0x90 && velocity > 0) {
        open.set(midi, tick);
      } else {
        const from = open.get(midi);
        if (from !== undefined) {
          notes.push({ tick: from, midi, length: Math.max(1, tick - from) });
          open.delete(midi);
        }
      }
      continue;
    }

    // Les autres messages de canal : deux octets, sauf deux qui n'en ont qu'un.
    at += command === 0xc0 || command === 0xd0 ? 1 : 2;
  }

  notes.sort((a, b) => a.tick - b.tick || a.midi - b.midi);
  return { track: { name, notes }, tempo };
}

function readVariable(
  data: Uint8Array,
  at: number,
  end: number,
): { value: number; next: number } {
  let value = 0;
  let index = at;
  // Cinq octets au plus : au-delà, le fichier est abîmé et la boucle
  // tournerait jusqu'à la fin de la piste.
  for (let i = 0; i < 5 && index < end; i++) {
    const byte = data[index++];
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return { value, next: index };
}

function read(data: Uint8Array, at: number, size: number): string {
  let out = "";
  for (let i = 0; i < size && at + i < data.byteLength; i++) {
    out += String.fromCharCode(data[at + i]);
  }
  return out;
}

function clampTempo(tempo: number): number {
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(tempo)));
}

/* --------------------------------------------- Du MIDI vers la composition */

/**
 * Ranger des notes MIDI dans la grille de l'app.
 *
 * C'est la traduction la plus violente du fichier, et il vaut mieux le dire :
 * l'app n'écrit pas n'importe quoi. Sa grille est en **degrés d'une gamme**, à
 * une note par case, et une case vaut une subdivision. Une mélodie venue
 * d'ailleurs y perd donc ses durées exactes, ses notes tenues et ses
 * superpositions.
 *
 * Ce qu'on garde, c'est ce qui compte : la hauteur et l'endroit. Chaque note
 * tombe sur la case la plus proche, et rejoint le degré dont elle est le plus
 * près — avec son altération si elle sort de la gamme. On ne devine pas, on
 * approche, et l'app annonce combien de notes elle a dû déplacer.
 */
export interface ImportReport {
  lanes: Lane[];
  tempo: number;
  /** Combien de notes n'ont pas trouvé leur place exacte. */
  approximated: number;
  /** Combien ont été perdues : deux notes dans la même case, hors tessiture. */
  dropped: number;
}

export function lanesFromMidi(
  file: MidiFile,
  key: string,
  division: number,
): ImportReport {
  const cellsPerBeat = Math.max(1, division);
  const lanes: Lane[] = [];
  let approximated = 0;
  let dropped = 0;

  for (const track of file.tracks) {
    const octave = bestOctave(track, key);
    const table = rowTable(key, octave);
    const taken = new Set<number>();
    const notes: MelodyNote[] = [];

    for (const note of track.notes) {
      // La case la plus proche, et non celle d'avant : une note jouée un
      // cheveu en retard appartient au temps qu'elle vise, pas au précédent.
      const at = Math.round((note.tick / file.ticks) * cellsPerBeat);
      if (at < 0) continue;

      const placed = nearestRow(table, note.midi);
      if (!placed) {
        dropped++;
        continue;
      }
      if (placed.gap !== 0) approximated++;

      // Une ligne de l'app est monodique : d'un accord plaqué, on garde la
      // note la plus aiguë, celle que l'oreille suit comme mélodie.
      const already = notes.find((candidate) => candidate.at === at);
      if (already) {
        dropped++;
        if (placed.row > already.row) {
          already.row = placed.row;
          already.shift = placed.shift;
        }
        continue;
      }

      taken.add(at);
      // La durée du fichier, arrondie à la case la plus proche — et jamais
      // moins d'une. Une note d'une milliseconde n'est pas une note, c'est un
      // artefact de quantification.
      const held = Math.max(
        1,
        Math.round((note.length / file.ticks) * cellsPerBeat),
      );
      notes.push({ at, row: placed.row, shift: placed.shift, length: held });
    }

    if (notes.length === 0) continue;
    const lane = newLane(track.name.trim() || `Ligne ${lanes.length + 1}`);
    lanes.push({ ...lane, octave, notes });
  }

  return { lanes, tempo: file.tempo, approximated, dropped };
}

/** Les hauteurs que la grille sait écrire, pour une tonalité et une octave. */
function rowTable(
  key: string,
  octave: number,
): { midi: number; row: number; shift: number }[] {
  const table: { midi: number; row: number; shift: number }[] = [];
  for (let row = 0; row < MELODY_ROWS; row++) {
    for (const shift of [0, -1, 1]) {
      table.push({ midi: rowPitch(key, row, shift, octave), row, shift });
    }
  }
  return table;
}

function nearestRow(
  table: { midi: number; row: number; shift: number }[],
  midi: number,
): { row: number; shift: number; gap: number } | null {
  let best: { row: number; shift: number; gap: number } | null = null;

  for (const entry of table) {
    const gap = Math.abs(entry.midi - midi);
    // Au-delà d'un demi-ton, ce n'est plus la même note : on préfère la perdre
    // que de la faire passer pour ce qu'elle n'est pas.
    if (gap > 1) continue;
    if (!best || gap < best.gap) {
      best = { row: entry.row, shift: entry.shift, gap };
    }
  }

  return best;
}

/**
 * L'octave de la ligne qui attrape le plus de notes de la piste.
 *
 * Une ligne de l'app ne couvre qu'une octave : une basse et un thème n'y
 * tiennent pas au même endroit. Plutôt que d'imposer le médium et de perdre la
 * moitié d'une ligne de basse, on essaie les trois registres et on garde celui
 * qui laisse le moins de notes dehors.
 */
function bestOctave(track: MidiTrack, key: string): number {
  let best = 0;
  let caught = -1;

  for (const octave of OCTAVES) {
    const table = rowTable(key, octave);
    let count = 0;
    for (const note of track.notes) {
      if (nearestRow(table, note.midi)) count++;
    }
    if (count > caught) {
      caught = count;
      best = octave;
    }
  }

  return best;
}
