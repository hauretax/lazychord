/**
 * Moteur de théorie musicale.
 *
 * Tout est dérivé de l'index de quinte d'une note : le nombre de quintes
 * justes qui la sépare de Do. F=-1, C=0, G=1, D=2, A=3, E=4, B=5, puis
 * chaque dièse ajoute +7 et chaque bémol -7 (F♯=6, D♭=-5, C♯=7…).
 *
 * Cet index donne gratuitement l'armure (index positif = n dièses, négatif =
 * n bémols), l'ordre du cercle des quintes, et le mineur relatif (+3 quintes).
 * Aucune gamme n'est écrite en dur : les orthographes exotiques (le Mi♯ de
 * Fa♯ majeur, le Si de Do♭ majeur) tombent juste toutes seules.
 *
 * Les notes sont manipulées en ASCII ("F#", "Bb") et formatées à l'affichage
 * avec les vrais glyphes (♯, ♭) par `formatNote`.
 */

export type Letter = "C" | "D" | "E" | "F" | "G" | "A" | "B";

/** Une note comme "C", "F#", "Bb", "E#" — lettre + altérations en ASCII. */
export type Note = string;

export interface Chord {
  /** Fondamentale, ex. "F#" */
  root: Note;
  /** Sa nature : majeur, mineur 7, diminué… */
  type: ChordType;
  /** Le degré, en chiffrage romain : "I", "ii", "vii°"… */
  roman: string;
  /** Nom affichable : "F♯m", "B°", "Dmaj7" */
  symbol: string;
  /** Les notes de l'accord : trois pour une triade, quatre avec la septième. */
  notes: Note[];
}

/** Une triade (trois sons) ou un accord de septième (quatre sons). */
export type ChordSize = 3 | 4;

export interface CirclePosition {
  /** 0 = Do, puis sens horaire (une quinte par cran). */
  index: number;
  /** Tonalité majeure, orthographe préférée. */
  major: Note;
  /** Mineur relatif (fondamentale seule, sans le "m"). */
  minor: Note;
  /** Orthographe enharmonique, là où elle existe (F♯ ↔ G♭). */
  enharmonic?: { major: Note; minor: Note };
  /** > 0 = nombre de dièses, < 0 = nombre de bémols, 0 = aucune altération. */
  signature: number;
}

const LETTERS: Letter[] = ["C", "D", "E", "F", "G", "A", "B"];

/** Hauteur (demi-tons depuis Do) de chaque lettre, sans altération. */
const LETTER_PITCH: Record<Letter, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Les lettres rangées par quintes, à partir de Fa (index de quinte -1). */
const LETTERS_BY_FIFTH: Letter[] = ["F", "C", "G", "D", "A", "E", "B"];

/** Ordre d'apparition des dièses à l'armure. */
const SHARP_ORDER: Letter[] = ["F", "C", "G", "D", "A", "E", "B"];

/** Ordre d'apparition des bémols : l'ordre des dièses à l'envers. */
const FLAT_ORDER: Letter[] = [...SHARP_ORDER].reverse();

/** Le mineur relatif est trois quintes au-dessus du majeur (Do → La). */
const RELATIVE_MINOR_FIFTHS = 3;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

/** Modulo qui reste positif, contrairement au % de JavaScript. */
function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Sépare "F#" en lettre + altération (+1 par ♯, -1 par ♭). */
function parseNote(note: Note): { letter: Letter; alteration: number } {
  const letter = note[0]?.toUpperCase() as Letter;
  if (!LETTERS.includes(letter)) {
    throw new Error(`Note invalide : "${note}"`);
  }
  let alteration = 0;
  for (const char of note.slice(1)) {
    if (char === "#") alteration += 1;
    else if (char === "b") alteration -= 1;
    else throw new Error(`Altération invalide dans "${note}" : "${char}"`);
  }
  return { letter, alteration };
}

/** Rend une altération en suffixe ASCII : 1 → "#", -2 → "bb". */
function alterationSuffix(alteration: number): string {
  return alteration >= 0 ? "#".repeat(alteration) : "b".repeat(-alteration);
}

/** Hauteur d'une note, en demi-tons depuis Do (0-11). */
export function pitchClass(note: Note): number {
  const { letter, alteration } = parseNote(note);
  return mod(LETTER_PITCH[letter] + alteration, 12);
}

/**
 * Hauteur absolue d'une note octaviée, dans la numérotation MIDI : "C4" → 60,
 * "G4" → 67. C'est ce qui permet de comparer deux cordes entre elles, et donc
 * de savoir laquelle sonne le plus grave.
 */
export function pitch(note: Note): number {
  const match = /^([A-Ga-g][#b]*)(-?\d+)$/.exec(note);
  if (!match) throw new Error(`Note octaviée invalide : "${note}"`);
  const [, name, octave] = match;
  const { letter, alteration } = parseNote(name);
  // Sans modulo : un Do♭ appartient à l'octave écrite mais sonne un demi-ton
  // plus bas, soit le Si de l'octave d'en dessous.
  return LETTER_PITCH[letter] + alteration + 12 * (Number(octave) + 1);
}

/**
 * Index de quinte d'une note : Fa=-1, Do=0, Sol=1… chaque dièse valant +7 et
 * chaque bémol -7. Pour une tonalité majeure, c'est exactement son armure.
 */
export function fifthsIndex(note: Note): number {
  const { letter, alteration } = parseNote(note);
  return LETTERS_BY_FIFTH.indexOf(letter) - 1 + alteration * 7;
}

/** L'opération inverse : la note située à `fifths` quintes de Do. */
export function noteFromFifths(fifths: number): Note {
  const letter = LETTERS_BY_FIFTH[mod(fifths + 1, 7)];
  const alteration = Math.floor((fifths + 1) / 7);
  return letter + alterationSuffix(alteration);
}

/**
 * L'armure d'une tonalité majeure : combien de dièses (> 0) ou de bémols (< 0)
 * elle porte. Sol majeur → 1, Ré♭ majeur → -5.
 */
export function keySignature(tonic: Note): number {
  return fifthsIndex(tonic);
}

/**
 * Les lettres altérées par l'armure, dans l'ordre où elles apparaissent sur la
 * portée. Fa♯ majeur (6 dièses) → ["F", "C", "G", "D", "A", "E"].
 */
export function signatureLetters(tonic: Note): Letter[] {
  const signature = keySignature(tonic);
  const order = signature >= 0 ? SHARP_ORDER : FLAT_ORDER;
  return Array.from(
    { length: Math.min(Math.abs(signature), 7) },
    (_, i) => order[i],
  );
}

/**
 * L'altération que l'armure impose à chaque lettre.
 *
 * C'est ce qui garantit une orthographe correcte : dans une tonalité, une
 * lettre porte toujours la même altération, donc il suffit de dérouler les
 * sept lettres à partir de la tonique. Au-delà de 7 altérations (tonalités
 * théoriques comme Sol♯ majeur), les lettres repassent et récoltent un double
 * dièse — ce que la boucle gère naturellement.
 */
function signatureMap(tonic: Note): Map<Letter, number> {
  const signature = keySignature(tonic);
  const order = signature >= 0 ? SHARP_ORDER : FLAT_ORDER;
  const step = signature >= 0 ? 1 : -1;
  const map = new Map<Letter, number>();
  for (let i = 0; i < Math.abs(signature); i++) {
    const letter = order[i % 7];
    map.set(letter, (map.get(letter) ?? 0) + step);
  }
  return map;
}

/** Les sept notes de la gamme majeure, correctement orthographiées. */
export function majorScale(tonic: Note): Note[] {
  const { letter } = parseNote(tonic);
  const signature = signatureMap(tonic);
  const start = LETTERS.indexOf(letter);
  return Array.from({ length: 7 }, (_, degree) => {
    const scaleLetter = LETTERS[(start + degree) % 7];
    return scaleLetter + alterationSuffix(signature.get(scaleLetter) ?? 0);
  });
}

/** Reconnaît un accord à ses intervalles, plutôt que de recopier une table. */
function identify(notes: Note[]): ChordType {
  const root = pitchClass(notes[0]);
  const intervals = notes.map((note) => mod(pitchClass(note) - root, 12));
  const type = CHORD_TYPES.find(
    (candidate) =>
      candidate.intervals.length === intervals.length &&
      candidate.intervals.every((interval, i) => interval === intervals[i]),
  );
  if (!type) throw new Error(`Accord non reconnu : ${notes.join(" ")}`);
  return type;
}

/**
 * Le chiffrage d'un degré. Il ne dépend que de la **triade** : le V reste le V,
 * qu'on le joue à trois sons ou en Sol7. Le chiffre dit la place dans la gamme,
 * la casse dit la nature — majuscule pour un majeur, minuscule pour un mineur,
 * et le ° pour un diminué.
 */
function romanFor(degree: number, triad: ChordType): string {
  const numeral =
    triad.id === "major" || triad.id === "aug"
      ? ROMAN[degree]
      : ROMAN[degree].toLowerCase();
  return numeral + (triad.id === "dim" ? "°" : triad.id === "aug" ? "+" : "");
}

/**
 * Les sept accords d'une tonalité majeure, obtenus en empilant des tierces dans
 * la gamme : une note sur deux.
 *
 * À trois sons on obtient les triades, à quatre les accords de septième. C'est
 * la même mécanique — on empile juste une tierce de plus — et c'est ce qui
 * explique qu'une tonalité majeure donne toujours, dans l'ordre, un maj7, deux
 * m7, un maj7, un 7, un m7 et un m7♭5.
 */
export function diatonicChords(tonic: Note, size: ChordSize = 3): Chord[] {
  const scale = majorScale(tonic);
  const steps = size === 3 ? [0, 2, 4] : [0, 2, 4, 6];

  return scale.map((_, degree) => {
    const at = (offsets: number[]) =>
      offsets.map((step) => scale[(degree + step) % 7]);

    const notes = at(steps);
    const type = identify(notes);
    return {
      root: notes[0],
      type,
      notes,
      roman: romanFor(degree, identify(at([0, 2, 4]))),
      symbol: formatNote(notes[0]) + type.suffix,
    };
  });
}

/**
 * Les 12 positions du cercle, dans le sens horaire depuis Do.
 *
 * Les cinq premiers crans se lisent côté dièses, les cinq derniers côté
 * bémols, et le bas du cercle porte les deux orthographes.
 */
export const CIRCLE: CirclePosition[] = Array.from({ length: 12 }, (_, index) => {
  // Au-delà de 6 crans, on bascule côté bémols : le 7e cran est Ré♭ (5 bémols)
  // plutôt que Do♯ (7 dièses), soit l'orthographe la plus simple à lire.
  const fifths = index <= 6 ? index : index - 12;
  const position: CirclePosition = {
    index,
    major: noteFromFifths(fifths),
    minor: noteFromFifths(fifths + RELATIVE_MINOR_FIFTHS),
    signature: fifths,
  };
  // Trois crans possèdent une orthographe alternative utilisable en pratique.
  if (index >= 5 && index <= 7) {
    const other = fifths > 0 ? fifths - 12 : fifths + 12;
    position.enharmonic = {
      major: noteFromFifths(other),
      minor: noteFromFifths(other + RELATIVE_MINOR_FIFTHS),
    };
  }
  return position;
});

export interface ChordType {
  id: string;
  /** Nom affiché dans le sélecteur. */
  label: string;
  /** Ce qu'on accole à la fondamentale : "Am", "G7", "B°". */
  suffix: string;
  /** Le groupe dans lequel le sélecteur le range. */
  family: ChordFamily;
  /** Les intervalles depuis la fondamentale, en demi-tons. */
  intervals: number[];
  /**
   * De combien de lettres chaque note s'éloigne de la fondamentale.
   *
   * Un accord ordinaire empile des tierces, donc saute une lettre sur deux :
   * ré-fa-la, soit [0, 2, 4]. Mais un sus4 remplace sa tierce par une quarte
   * (ré-sol-la, [0, 3, 4]) et une sixte ajoute une sixte (ré-fa-la-si). C'est
   * cette suite qui donne les bonnes lettres — et donc la bonne orthographe :
   * le Do♭ d'un Ré diminué 7, jamais un Si.
   */
  steps: number[];
}

/**
 * Les accords qu'on sait dessiner sur un manche.
 *
 * L'ordre compte : les sept premiers sont ceux qu'une tonalité majeure produit
 * d'elle-même (les trois triades, puis les quatre accords de septième). Les
 * suivants sont des couleurs qu'aucun degré ne fournit — voir `keysContaining`.
 */
/** Les familles du sélecteur : trente-neuf types en vrac seraient illisibles. */
export type ChordFamily =
  | "triades"
  | "septiemes"
  | "sixtes"
  | "suspendus"
  | "enrichis"
  | "alteres";

export const FAMILY_LABELS: Record<ChordFamily, string> = {
  triades: "Triades",
  septiemes: "Septièmes",
  sixtes: "Sixtes",
  suspendus: "Suspendus",
  enrichis: "Enrichis",
  alteres: "Altérés",
};

/** Les lettres d'un empilement de tierces : une sur deux. */
const T3 = [0, 2, 4];
const T4 = [0, 2, 4, 6];
const T5 = [0, 2, 4, 6, 1];
const T6 = [0, 2, 4, 6, 1, 3];

/**
 * Tous les accords qu'on sait dessiner — trente-neuf types, tous présents dans
 * la base pour les deux instruments et les douze fondamentales.
 *
 * `intervals` donne les demi-tons depuis la fondamentale, `steps` le saut de
 * lettres. Les deux ensemble donnent la bonne orthographe : un 7♯9 a un ré♯
 * (une seconde haussée), jamais un mi♭ — même son, autre lettre.
 */
export const CHORD_TYPES: ChordType[] = [
  // Les triades. Les trois premières sont celles des anneaux du cercle.
  { id: "major", label: "Majeur", suffix: "", family: "triades", intervals: [0, 4, 7], steps: T3 },
  { id: "minor", label: "Mineur", suffix: "m", family: "triades", intervals: [0, 3, 7], steps: T3 },
  { id: "dim", label: "Diminué", suffix: "°", family: "triades", intervals: [0, 3, 6], steps: T3 },
  { id: "aug", label: "Augmenté", suffix: "+", family: "triades", intervals: [0, 4, 8], steps: T3 },

  // Les septièmes. Les quatre premières sont celles d'une tonalité majeure.
  { id: "maj7", label: "Majeur 7", suffix: "maj7", family: "septiemes", intervals: [0, 4, 7, 11], steps: T4 },
  { id: "min7", label: "Mineur 7", suffix: "m7", family: "septiemes", intervals: [0, 3, 7, 10], steps: T4 },
  { id: "dom7", label: "7e de dominante", suffix: "7", family: "septiemes", intervals: [0, 4, 7, 10], steps: T4 },
  { id: "halfDim", label: "Mineur 7 ♭5", suffix: "m7♭5", family: "septiemes", intervals: [0, 3, 6, 10], steps: T4 },
  { id: "dim7", label: "Diminué 7", suffix: "°7", family: "septiemes", intervals: [0, 3, 6, 9], steps: T4 },
  { id: "mmaj7", label: "Mineur majeur 7", suffix: "mMaj7", family: "septiemes", intervals: [0, 3, 7, 11], steps: T4 },

  // Les sixtes : la sixte s'ajoute, elle ne remplace rien.
  { id: "sixth", label: "Sixte", suffix: "6", family: "sixtes", intervals: [0, 4, 7, 9], steps: [0, 2, 4, 5] },
  { id: "m6", label: "Mineur 6", suffix: "m6", family: "sixtes", intervals: [0, 3, 7, 9], steps: [0, 2, 4, 5] },
  { id: "sixNine", label: "Sixte 9", suffix: "6/9", family: "sixtes", intervals: [0, 4, 7, 9, 14], steps: [0, 2, 4, 5, 1] },
  { id: "m69", label: "Mineur 6/9", suffix: "m6/9", family: "sixtes", intervals: [0, 3, 7, 9, 14], steps: [0, 2, 4, 5, 1] },

  // Les suspendus : la tierce cède la place. Ni majeurs, ni mineurs.
  { id: "sus2", label: "Sus2", suffix: "sus2", family: "suspendus", intervals: [0, 2, 7], steps: [0, 1, 4] },
  { id: "sus4", label: "Sus4", suffix: "sus4", family: "suspendus", intervals: [0, 5, 7], steps: [0, 3, 4] },
  { id: "7sus4", label: "7 sus4", suffix: "7sus4", family: "suspendus", intervals: [0, 5, 7, 10], steps: [0, 3, 4, 6] },

  // Les enrichis : on continue d'empiler des tierces au-delà de la septième.
  { id: "add9", label: "Add9", suffix: "add9", family: "enrichis", intervals: [0, 4, 7, 14], steps: [0, 2, 4, 1] },
  { id: "madd9", label: "Mineur add9", suffix: "m(add9)", family: "enrichis", intervals: [0, 3, 7, 14], steps: [0, 2, 4, 1] },
  { id: "9", label: "9e", suffix: "9", family: "enrichis", intervals: [0, 4, 7, 10, 14], steps: T5 },
  { id: "m9", label: "Mineur 9", suffix: "m9", family: "enrichis", intervals: [0, 3, 7, 10, 14], steps: T5 },
  { id: "maj9", label: "Majeur 9", suffix: "maj9", family: "enrichis", intervals: [0, 4, 7, 11, 14], steps: T5 },
  { id: "mmaj9", label: "Mineur majeur 9", suffix: "mMaj9", family: "enrichis", intervals: [0, 3, 7, 11, 14], steps: T5 },
  { id: "11", label: "11e", suffix: "11", family: "enrichis", intervals: [0, 4, 7, 10, 14, 17], steps: T6 },
  { id: "m11", label: "Mineur 11", suffix: "m11", family: "enrichis", intervals: [0, 3, 7, 10, 14, 17], steps: T6 },
  { id: "maj11", label: "Majeur 11", suffix: "maj11", family: "enrichis", intervals: [0, 4, 7, 11, 14, 17], steps: T6 },
  { id: "mmaj11", label: "Mineur majeur 11", suffix: "mMaj11", family: "enrichis", intervals: [0, 3, 7, 11, 14, 17], steps: T6 },
  { id: "13", label: "13e", suffix: "13", family: "enrichis", intervals: [0, 4, 7, 10, 14, 21], steps: [0, 2, 4, 6, 1, 5] },
  { id: "maj13", label: "Majeur 13", suffix: "maj13", family: "enrichis", intervals: [0, 4, 7, 11, 14, 21], steps: [0, 2, 4, 6, 1, 5] },

  // Les altérés : une note de l'accord est haussée ou baissée. Ce sont les
  // couleurs du jazz — tendues, instables, jamais au repos.
  { id: "7b5", label: "7 ♭5", suffix: "7♭5", family: "alteres", intervals: [0, 4, 6, 10], steps: T4 },
  { id: "aug7", label: "7 ♯5", suffix: "7♯5", family: "alteres", intervals: [0, 4, 8, 10], steps: T4 },
  { id: "maj7b5", label: "Majeur 7 ♭5", suffix: "maj7♭5", family: "alteres", intervals: [0, 4, 6, 11], steps: T4 },
  { id: "maj7#5", label: "Majeur 7 ♯5", suffix: "maj7♯5", family: "alteres", intervals: [0, 4, 8, 11], steps: T4 },
  { id: "mmaj7b5", label: "Mineur majeur 7 ♭5", suffix: "mMaj7♭5", family: "alteres", intervals: [0, 3, 6, 11], steps: T4 },
  { id: "7b9", label: "7 ♭9", suffix: "7♭9", family: "alteres", intervals: [0, 4, 7, 10, 13], steps: T5 },
  { id: "7#9", label: "7 ♯9", suffix: "7♯9", family: "alteres", intervals: [0, 4, 7, 10, 15], steps: T5 },
  { id: "9b5", label: "9 ♭5", suffix: "9♭5", family: "alteres", intervals: [0, 4, 6, 10, 14], steps: T5 },
  { id: "aug9", label: "9 ♯5", suffix: "9♯5", family: "alteres", intervals: [0, 4, 8, 10, 14], steps: T5 },
  { id: "9#11", label: "9 ♯11", suffix: "9♯11", family: "alteres", intervals: [0, 4, 7, 10, 14, 18], steps: T6 },
];

/**
 * Les sept accords qu'une tonalité majeure produit d'elle-même — les seuls qui
 * puissent occuper un degré. Tout le reste est une couleur qu'on pose par-dessus.
 */
const DIATONIC_TYPES = new Set([
  "major",
  "minor",
  "dim",
  "maj7",
  "min7",
  "dom7",
  "halfDim",
]);

export function isDiatonic(type: ChordType): boolean {
  return DIATONIC_TYPES.has(type.id);
}

/**
 * Les notes d'un accord, correctement orthographiées.
 *
 * Les lettres viennent de `steps`, et l'altération de chacune est celle qui
 * tombe sur la bonne hauteur. C'est ce qui donne le Do♭ d'un Ré diminué 7 : la
 * quatrième lettre après ré est do, et il faut la baisser d'un demi-ton.
 */
export function chordNotes(root: Note, type: ChordType): Note[] {
  const { letter } = parseNote(root);
  const start = LETTERS.indexOf(letter);
  const base = pitchClass(root);

  return type.steps.map((step, index) => {
    const noteLetter = LETTERS[(start + step) % 7];
    const wanted = mod(base + type.intervals[index], 12);
    // Ramené dans [-6, 5] : on prend l'altération la plus simple qui tombe juste.
    const alteration = mod(wanted - LETTER_PITCH[noteLetter] + 6, 12) - 6;
    return noteLetter + alterationSuffix(alteration);
  });
}

export function chordTypeById(id: string): ChordType {
  const type = CHORD_TYPES.find((candidate) => candidate.id === id);
  if (!type) throw new Error(`Type d'accord introuvable : ${id}`);
  return type;
}

export type DegreeRole = "repos" | "depart" | "tension";

export interface DegreeMeaning {
  roman: string;
  role: DegreeRole;
  /** Le nom savant, celui qu'on croise dans les livres. */
  name: string;
  what: string;
}

/**
 * Ce que chaque degré *fait*, au-delà de sa place dans la gamme. C'est le point
 * qui débloque tout : les sept accords se rangent en trois familles, et une
 * progression n'est qu'un aller-retour entre elles.
 */
export const DEGREES: DegreeMeaning[] = [
  {
    roman: "I",
    role: "repos",
    name: "tonique",
    what: "La maison. Tout part d'ici et tout y revient.",
  },
  {
    roman: "ii",
    role: "depart",
    name: "sus-tonique",
    what: "On s'éloigne, en douceur. Prépare presque toujours le V.",
  },
  {
    roman: "iii",
    role: "repos",
    name: "médiante",
    what: "Une doublure du I, en plus sombre : il en partage deux notes sur trois.",
  },
  {
    roman: "IV",
    role: "depart",
    name: "sous-dominante",
    what: "On s'éloigne, franchement. Le grand large, sans tension.",
  },
  {
    roman: "V",
    role: "tension",
    name: "dominante",
    what: "La tension. Il contient la sensible, qui démange de retomber sur la tonique.",
  },
  {
    roman: "vi",
    role: "repos",
    name: "sus-dominante",
    what: "Le relatif mineur : les mêmes notes que le I, mais mélancoliques.",
  },
  {
    roman: "vii°",
    role: "tension",
    name: "sensible",
    what: "Diminué, donc bancal par construction : il ne peut que se résoudre.",
  },
];

export const ROLES: Record<DegreeRole, { label: string; what: string }> = {
  repos: {
    label: "Repos",
    what: "On est chez soi. Rien ne tire nulle part.",
  },
  depart: {
    label: "Départ",
    what: "On quitte la maison. Ça bouge, mais ça ne tire pas encore.",
  },
  tension: {
    label: "Tension",
    what: "Ça tire vers le I. C'est ce qui donne envie de rentrer.",
  },
};

/** Les hauteurs (0-11) que contient un accord, sans considération d'octave. */
export function chordPitchClasses(root: Note, type: ChordType): number[] {
  const base = pitchClass(root);
  return type.intervals.map((interval) => mod(base + interval, 12));
}

export interface Mode {
  id: string;
  name: string;
  /** Le degré de la gamme majeure sur lequel il se pose. 0 = ionien. */
  degree: number;
  /** Ce qu'il sonne. */
  what: string;
  /**
   * La note qui grince, quand il y en a une : son rang dans la gamme (0-6).
   *
   * Ce n'est pas une note interdite — c'est une note qui, tenue sur l'accord,
   * frotte contre lui. On la traverse, on ne s'y pose pas.
   */
  avoid?: number;
  avoidWhy?: string;
}

/**
 * Les sept modes du majeur.
 *
 * Ce ne sont pas sept gammes : c'est **une** gamme, jouée depuis sept endroits.
 * Mi dorien, ce sont les notes de ré majeur centrées sur mi — même armure, même
 * cran du cercle. Seul le centre de gravité bouge, et avec lui toute la couleur.
 */
export const MODES: Mode[] = [
  {
    id: "ionien",
    name: "Ionien",
    degree: 0,
    what: "Le majeur lui-même. Lumineux, au repos — c'est la maison.",
    avoid: 3,
    avoidWhy:
      "la quarte est à un demi-ton de la tierce majeure : tenue, elle grince contre elle",
  },
  {
    id: "dorien",
    name: "Dorien",
    degree: 1,
    what:
      "Mineur, mais sa sixte reste majeure : mélancolique sans être triste. Le mode du jazz modal et du funk.",
  },
  {
    id: "phrygien",
    name: "Phrygien",
    degree: 2,
    what:
      "Mineur sombre. Sa seconde mineure, collée à la tonique, lui donne sa couleur espagnole.",
    avoid: 1,
    avoidWhy:
      "la seconde mineure est à un demi-ton de la tonique : c'est sa couleur, mais elle ne se tient pas",
  },
  {
    id: "lydien",
    name: "Lydien",
    degree: 3,
    what:
      "Majeur, avec une quarte augmentée. Flottant, suspendu — et aucune note n'y grince. C'est pour ça qu'on l'aime.",
  },
  {
    id: "mixolydien",
    name: "Mixolydien",
    degree: 4,
    what:
      "Majeur, mais sa septième est mineure : il ne se repose jamais tout à fait. Le mode du blues et du rock.",
    avoid: 3,
    avoidWhy: "la quarte frotte contre la tierce majeure, comme en ionien",
  },
  {
    id: "eolien",
    name: "Éolien",
    degree: 5,
    what: "Le mineur naturel. Le mode triste par excellence.",
    avoid: 5,
    avoidWhy: "la sixte mineure est à un demi-ton de la quinte : elle assombrit tout",
  },
  {
    id: "locrien",
    name: "Locrien",
    degree: 6,
    what:
      "Sa quinte est diminuée : rien n'y tient debout. On ne s'y installe pas, on le traverse.",
    avoid: 1,
    avoidWhy: "la seconde mineure est collée à une tonique déjà bancale",
  },
];

export function modeById(id: string): Mode {
  const mode = MODES.find((candidate) => candidate.id === id);
  if (!mode) throw new Error(`Mode inconnu : "${id}"`);
  return mode;
}

/** Les intervalles de la gamme majeure, en demi-tons — la règle qu'on compare. */
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

/**
 * Les sept notes d'un mode : la gamme de la tonalité, tournée pour commencer sur
 * le degré du mode. Ce sont exactement les mêmes notes.
 */
export function modeScale(key: Note, mode: Mode): Note[] {
  const scale = majorScale(key);
  return Array.from(
    { length: 7 },
    (_, index) => scale[(mode.degree + index) % 7],
  );
}

/**
 * Le chiffrage des degrés d'un mode : `1 2 ♭3 4 5 6 ♭7` pour le dorien.
 *
 * Rien n'est écrit en dur : on compare chaque note à ce qu'elle serait dans un
 * majeur, et on note l'écart. C'est ce qui rend le mode lisible d'un coup d'œil
 * — le ♭3 du dorien saute aux yeux, et c'est lui qui le rend mineur.
 */
export function modeDegrees(scale: Note[]): string[] {
  const tonic = pitchClass(scale[0]);
  return scale.map((note, index) => {
    const heard = mod(pitchClass(note) - tonic, 12);
    const shift = heard - MAJOR_INTERVALS[index];
    const sign = shift === 0 ? "" : shift > 0 ? "♯".repeat(shift) : "♭".repeat(-shift);
    return sign + (index + 1);
  });
}

/** Le rôle d'une note dans son accord. */
export interface ChordDegree {
  note: Note;
  /** Le chiffrage court : `1`, `♭3`, `♭5`, `7`, `♯9`… */
  figure: string;
  /** Le rôle en clair : « tierce mineure », « quinte diminuée ». */
  role: string;
}

const DEGREE_NAMES: Record<number, string> = {
  1: "fondamentale",
  2: "seconde",
  3: "tierce",
  4: "quarte",
  5: "quinte",
  6: "sixte",
  7: "septième",
  9: "neuvième",
  11: "onzième",
  13: "treizième",
};

/** La quarte et la quinte ne sont ni majeures ni mineures : elles sont justes. */
const PERFECT = new Set([1, 4, 5, 11]);

/**
 * Ce que chaque note fait dans l'accord.
 *
 * Même mécanique que pour les modes : on compare l'intervalle à ce qu'il serait
 * dans un majeur, et l'écart nomme la note. C'est ce qui distingue un `♭5` d'un
 * `5` — et donc un accord diminué d'un accord mineur, alors que leurs deux
 * premières notes sont identiques.
 *
 * Au-delà de l'octave, la seconde devient la neuvième, la quarte l'onzième, la
 * sixte la treizième : c'est la même note, mais empilée par-dessus la septième.
 */
export function chordDegrees(root: Note, type: ChordType): ChordDegree[] {
  const notes = chordNotes(root, type);
  const base = pitchClass(root);

  return notes.map((note, index) => {
    const step = type.steps[index];
    const interval = type.intervals[index];

    // Ce qui dépasse l'octave est un enrichissement : la 2 devient 9, la 4 → 11.
    const degree = interval > 12 ? step + 8 : step + 1;

    const heard = mod(pitchClass(note) - base, 12);
    const shift = heard - MAJOR_INTERVALS[step];

    const figure =
      (shift === 0 ? "" : shift > 0 ? "♯".repeat(shift) : "♭".repeat(-shift)) +
      degree;

    const quality =
      degree === 1
        ? ""
        : shift === 0
          ? PERFECT.has(degree)
            ? " juste"
            : " majeure"
          : shift < 0
            ? PERFECT.has(degree)
              ? " diminuée"
              : " mineure"
            : " augmentée";

    return { note, figure, role: DEGREE_NAMES[degree] + quality };
  });
}

/** La formule d'une gamme : `T T ½ T T T ½` pour le majeur. */
export function modeFormula(scale: Note[]): string[] {
  return scale.map((note, index) => {
    const next = scale[(index + 1) % 7];
    const step = mod(pitchClass(next) - pitchClass(note), 12);
    return step === 2 ? "T" : step === 1 ? "½" : `${step / 2}T`;
  });
}

/**
 * La tonalité dont ce mode est issu.
 *
 * On cherche celle qui, sur le degré du mode, produit exactement la note voulue.
 * Mi dorien vient de ré majeur, parce que le 2e degré de ré majeur est un mi. Et
 * l'orthographe suit : qui demande un Sol♭ lydien obtient Ré♭ majeur, pas Do♯.
 */
export function parentKeyOf(
  tonic: Note,
  mode: Mode,
): { index: number; key: Note } {
  const target = pitchClass(tonic);
  const { letter } = parseNote(tonic);

  let fallback: { index: number; key: Note } | undefined;

  for (const position of CIRCLE) {
    const spellings = [position.major, position.enharmonic?.major].filter(
      (candidate): candidate is Note => candidate !== undefined,
    );

    for (const key of spellings) {
      const found = modeScale(key, mode)[0];
      if (pitchClass(found) !== target) continue;

      const candidate = { index: position.index, key };
      // La bonne orthographe est celle qui écrit la tonique avec sa lettre.
      if (parseNote(found).letter === letter) return candidate;
      fallback ??= candidate;
    }
  }

  if (!fallback) throw new Error(`Mode introuvable : ${tonic} ${mode.name}`);
  return fallback;
}

export interface KeyMatch {
  /** Le cran du cercle, pour pouvoir y aller directement. */
  index: number;
  /** La tonique, dans l'orthographe qui fait tomber l'accord juste. */
  tonic: Note;
  /** Le relatif mineur, qui partage exactement les mêmes accords. */
  relativeMinor: Note;
  /** Le degré occupé, de 0 à 6. */
  degree: number;
  /** L'accord tel qu'il s'écrit dans cette tonalité — Sol♭ plutôt que Fa♯. */
  chord: Chord;
  /** Les sept accords de la tonalité, à la même taille que l'accord cherché. */
  chords: Chord[];
}

/**
 * La question à l'envers : « j'ai cet accord, où vit-il ? »
 *
 * On passe les douze tonalités en revue et on regarde si l'une d'elles produit
 * exactement cet accord, sur exactement cette fondamentale. La fondamentale doit
 * correspondre, sinon un Ré6 (ré fa♯ la si) se ferait passer pour le vi de ré
 * majeur — il en a les notes, mais c'est un Sim7, pas un accord de ré.
 *
 * Le type d'accord suffit d'ailleurs à deviner le résultat : un maj7 ne peut
 * être que I ou IV, un m7 que ii, iii ou vi, un 7 que V, un m7♭5 que vii. Les
 * autres types (sus, augmenté, sixte, diminué 7) ne sortent d'aucune gamme
 * majeure : la liste revient vide, et c'est la bonne réponse.
 */
export function keysContaining(root: Note, type: ChordType): KeyMatch[] {
  // Une gamme majeure ne produit que sept accords. Un sus, un augmenté, un
  // enrichi n'en sont pas : ils n'occupent aucun degré, et la liste vide est la
  // bonne réponse — pas un trou dans les données.
  if (!isDiatonic(type)) return [];

  const target = pitchClass(root);
  const wanted = signatureOf(chordPitchClasses(root, type));
  const size: ChordSize = type.intervals.length === 4 ? 4 : 3;
  const { letter } = parseNote(root);

  const matches: KeyMatch[] = [];

  for (const position of CIRCLE) {
    // Au bas du cercle, une tonalité s'écrit de deux façons. On retient celle
    // qui orthographie l'accord comme l'utilisateur l'a demandé : qui cherche un
    // Fa♯ veut lire « Fa♯, degré IV de Do♯ majeur », pas « Sol♭ … de Ré♭ majeur ».
    const spellings = [position.major, position.enharmonic?.major].filter(
      (candidate): candidate is Note => candidate !== undefined,
    );

    let found: KeyMatch | undefined;

    for (const tonic of spellings) {
      const chords = diatonicChords(tonic, size);
      const degree = chords.findIndex(
        (chord) =>
          pitchClass(chord.root) === target &&
          signatureOf(chord.notes.map(pitchClass)) === wanted,
      );
      if (degree === -1) continue;

      const chord = chords[degree];
      const candidate: KeyMatch = {
        index: position.index,
        tonic,
        relativeMinor:
          tonic === position.major
            ? position.minor
            : (position.enharmonic?.minor ?? position.minor),
        degree,
        chord,
        chords,
      };

      // La première orthographe qui tombe juste fait l'affaire, mais celle qui
      // écrit l'accord avec la même lettre que la demande est meilleure.
      if (!found || parseNote(chord.root).letter === letter) found = candidate;
      if (parseNote(chord.root).letter === letter) break;
    }

    if (found) matches.push(found);
  }

  // Par degré, et non dans l'ordre du cercle : on veut lire « il est le I de
  // ceci, le IV de cela », du rôle le plus central au plus périphérique.
  return matches.sort((a, b) => a.degree - b.degree);
}

/** Une empreinte d'accord, insensible à l'ordre et aux doublures. */
function signatureOf(pitches: number[]): string {
  return [...new Set(pitches)].sort((a, b) => a - b).join(",");
}

/** Retrouve la position d'une tonalité sur le cercle, quelle que soit son orthographe. */
export function circleIndexOf(tonic: Note): number {
  const target = pitchClass(tonic);
  const index = CIRCLE.findIndex(
    (position) => pitchClass(position.major) === target,
  );
  if (index === -1) throw new Error(`Tonalité hors du cercle : "${tonic}"`);
  return index;
}

/** Passe de l'ASCII aux vrais glyphes pour l'affichage : "F#" → "F♯". */
export function formatNote(note: Note): string {
  return note.replace(/#/g, "♯").replace(/b/g, "♭");
}

const FRENCH_LETTERS: Record<Letter, string> = {
  C: "do",
  D: "ré",
  E: "mi",
  F: "fa",
  G: "sol",
  A: "la",
  B: "si",
};

/** Nom français d'une note, pour les libellés d'accessibilité : "F#" → "fa dièse". */
export function frenchName(note: Note): string {
  const { letter, alteration } = parseNote(note);
  const suffix =
    alteration === 0
      ? ""
      : alteration > 0
        ? ` ${"double ".repeat(alteration - 1)}dièse`
        : ` ${"double ".repeat(-alteration - 1)}bémol`;
  return FRENCH_LETTERS[letter] + suffix;
}

/** Décrit une armure en toutes lettres : "2 dièses", "aucune altération". */
export function describeSignature(tonic: Note): string {
  const signature = keySignature(tonic);
  if (signature === 0) return "aucune altération";
  const count = Math.abs(signature);
  const kind = signature > 0 ? "dièse" : "bémol";
  return `${count} ${kind}${count > 1 ? "s" : ""}`;
}
