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
  return spell(root, type.intervals, type.steps);
}

/**
 * Orthographie une suite d'intervalles à partir d'une fondamentale.
 *
 * Les lettres viennent de `steps`, l'altération de chacune est celle qui tombe
 * sur la bonne hauteur. Un accord et une gamme se construisent exactement
 * pareil : c'est la même fonction qui donne le Do♭ d'un Ré diminué 7 et le Sol♭
 * d'un Do blues.
 */
function spell(root: Note, intervals: number[], steps: number[]): Note[] {
  const { letter } = parseNote(root);
  const start = LETTERS.indexOf(letter);
  const base = pitchClass(root);

  return steps.map((step, index) => {
    const noteLetter = LETTERS[(start + step) % 7];
    const wanted = mod(base + intervals[index], 12);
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

export type ScaleFamily =
  | "modes"
  | "pentatoniques"
  | "mineures"
  | "jazz"
  | "symetriques";

export const SCALE_FAMILY_LABELS: Record<ScaleFamily, string> = {
  modes: "Les modes du majeur",
  pentatoniques: "Pentatoniques et blues",
  mineures: "Mineures",
  jazz: "Couleurs du jazz",
  symetriques: "Symétriques",
};

export interface ScaleType {
  id: string;
  name: string;
  family: ScaleFamily;
  /** Les intervalles depuis la tonique, en demi-tons. */
  intervals: number[];
  /**
   * De combien de lettres chaque note s'éloigne de la tonique.
   *
   * C'est ce qui donne l'orthographe. Une gamme diminuée compte huit notes pour
   * sept lettres : l'une d'elles sert deux fois (la♭ puis la), et c'est ainsi
   * qu'on l'écrit vraiment.
   */
  steps: number[];
  what: string;
  /**
   * Le degré de la gamme majeure dont cette gamme est un mode.
   *
   * Les sept modes en ont un : c'est ce qui les relie au cercle. Les autres n'en
   * ont pas — elles ne sortent d'aucune tonalité, et c'est justement pour ça
   * qu'elles servent sur les accords qui n'ont aucun degré.
   */
  parentDegree?: number;
  /** La note qui grince : son rang dans la gamme. */
  avoid?: number;
  avoidWhy?: string;
}

/** Les sept lettres d'affilée : le cas de la plupart des gammes. */
const SEVEN = [0, 1, 2, 3, 4, 5, 6];

/**
 * Les gammes.
 *
 * Les sept premières sont **une seule** gamme jouée depuis sept endroits : mi
 * dorien, ce sont les notes de ré majeur centrées sur mi. Même armure, même cran
 * du cercle — seul le centre de gravité bouge.
 *
 * Les suivantes ne sont modes de rien : elles ne sortent d'aucune tonalité. C'est
 * précisément ce qui les rend indispensables — ce sont elles qui rendent jouables
 * les accords qui n'occupent aucun degré.
 */
export const SCALES: ScaleType[] = [
  {
    id: "ionien",
    name: "Ionien",
    family: "modes",
    parentDegree: 0,
    intervals: [0, 2, 4, 5, 7, 9, 11],
    steps: SEVEN,
    what: "Le majeur lui-même. Lumineux, au repos — c'est la maison.",
    avoid: 3,
    avoidWhy:
      "la quarte est à un demi-ton de la tierce majeure : tenue, elle grince contre elle",
  },
  {
    id: "dorien",
    name: "Dorien",
    family: "modes",
    parentDegree: 1,
    intervals: [0, 2, 3, 5, 7, 9, 10],
    steps: SEVEN,
    what:
      "Mineur, mais sa sixte reste majeure : mélancolique sans être triste. Le mode du jazz modal et du funk.",
  },
  {
    id: "phrygien",
    name: "Phrygien",
    family: "modes",
    parentDegree: 2,
    intervals: [0, 1, 3, 5, 7, 8, 10],
    steps: SEVEN,
    what:
      "Mineur sombre. Sa seconde mineure, collée à la tonique, lui donne sa couleur espagnole.",
    avoid: 1,
    avoidWhy:
      "la seconde mineure est à un demi-ton de la tonique : c'est sa couleur, mais elle ne se tient pas",
  },
  {
    id: "lydien",
    name: "Lydien",
    family: "modes",
    parentDegree: 3,
    intervals: [0, 2, 4, 6, 7, 9, 11],
    steps: SEVEN,
    what:
      "Majeur, avec une quarte augmentée. Flottant, suspendu — et aucune note n'y grince. C'est pour ça qu'on l'aime.",
  },
  {
    id: "mixolydien",
    name: "Mixolydien",
    family: "modes",
    parentDegree: 4,
    intervals: [0, 2, 4, 5, 7, 9, 10],
    steps: SEVEN,
    what:
      "Majeur, mais sa septième est mineure : il ne se repose jamais tout à fait. Le mode du blues et du rock.",
    avoid: 3,
    avoidWhy: "la quarte frotte contre la tierce majeure, comme en ionien",
  },
  {
    id: "eolien",
    name: "Éolien",
    family: "modes",
    parentDegree: 5,
    intervals: [0, 2, 3, 5, 7, 8, 10],
    steps: SEVEN,
    what: "Le mineur naturel. Le mode triste par excellence.",
    avoid: 5,
    avoidWhy:
      "la sixte mineure est à un demi-ton de la quinte : elle assombrit tout",
  },
  {
    id: "locrien",
    name: "Locrien",
    family: "modes",
    parentDegree: 6,
    intervals: [0, 1, 3, 5, 6, 8, 10],
    steps: SEVEN,
    what:
      "Sa quinte est diminuée : rien n'y tient debout. On ne s'y installe pas, on le traverse.",
    avoid: 1,
    avoidWhy: "la seconde mineure est collée à une tonique déjà bancale",
  },

  {
    id: "penta-majeure",
    name: "Pentatonique majeure",
    family: "pentatoniques",
    intervals: [0, 2, 4, 7, 9],
    steps: [0, 1, 2, 4, 5],
    what:
      "Le majeur amputé de ses deux notes qui grincent — la quarte et la septième. Il ne reste que du solide : c'est la gamme sur laquelle on ne peut pas se tromper. La première qu'on travaille, et souvent la dernière qu'on quitte.",
  },
  {
    id: "penta-mineure",
    name: "Pentatonique mineure",
    family: "pentatoniques",
    intervals: [0, 3, 5, 7, 10],
    steps: [0, 2, 3, 4, 6],
    what:
      "La même, vue depuis sa sixte : cinq notes qui vont sur presque tout ce qui est mineur. Le rock entier tient là-dedans.",
  },
  {
    id: "blues",
    name: "Blues",
    family: "pentatoniques",
    intervals: [0, 3, 5, 6, 7, 10],
    steps: [0, 2, 3, 4, 4, 6],
    what:
      "La pentatonique mineure, plus une note : la quinte bémol. Elle ne s'écrit dans aucune gamme classique — c'est la « blue note », celle qui gratte, celle qu'on fait glisser vers la quinte.",
  },

  {
    id: "mineur-harmonique",
    name: "Mineur harmonique",
    family: "mineures",
    intervals: [0, 2, 3, 5, 7, 8, 11],
    steps: SEVEN,
    what:
      "Le mineur naturel dont on a remonté la septième, pour lui rendre une sensible — sans elle, le mineur n'avait pas de dominante qui tire vers lui. L'écart d'un ton et demi qui en résulte lui donne son parfum oriental.",
  },
  {
    id: "mineur-melodique",
    name: "Mineur mélodique",
    family: "mineures",
    intervals: [0, 2, 3, 5, 7, 9, 11],
    steps: SEVEN,
    what:
      "Un majeur dont seule la tierce est mineure. Il corrige le saut du mineur harmonique tout en gardant sa sensible. C'est la gamme du mMaj7 — et la mère de toutes les couleurs du jazz.",
  },

  {
    id: "lydien-dominant",
    name: "Lydien dominant",
    family: "jazz",
    intervals: [0, 2, 4, 6, 7, 9, 10],
    steps: SEVEN,
    what:
      "Un mixolydien à quarte augmentée : la 7e mineure de la dominante, mais sans la quarte qui grinçait. C'est la gamme des accords 7♯11 et 13.",
  },
  {
    id: "lydien-augmente",
    name: "Lydien augmenté",
    family: "jazz",
    intervals: [0, 2, 4, 6, 8, 9, 11],
    steps: SEVEN,
    what:
      "Un lydien dont la quinte est augmentée : la gamme du maj7♯5. Suspendue, sans aucun point d'appui — elle plane.",
  },
  {
    id: "alteree",
    name: "Altérée",
    family: "jazz",
    intervals: [0, 1, 3, 4, 6, 8, 10],
    steps: [0, 1, 2, 2, 4, 5, 6],
    what:
      "Toutes les tensions d'une dominante, réunies : ♭9, ♯9, ♭5, ♯5. Rien n'y est stable, et c'est le but — elle ne sert qu'à rendre la résolution plus violente. (Son ♭3 s'appelle ♯9 dans les grilles, et son ♭6, ♯5 : même note, autre lecture.)",
  },

  {
    id: "dim-ton-demi",
    name: "Diminuée (ton–demi)",
    family: "symetriques",
    intervals: [0, 2, 3, 5, 6, 8, 9, 11],
    steps: [0, 1, 2, 3, 4, 5, 5, 6],
    what:
      "Huit notes, ton et demi-ton en alternance. Parfaitement symétrique : elle n'appartient à aucune tonalité, et se répète tous les trois demi-tons. C'est la gamme de l'accord diminué 7.",
  },
  {
    id: "dim-demi-ton",
    name: "Diminuée (demi–ton)",
    family: "symetriques",
    intervals: [0, 1, 3, 4, 6, 7, 9, 10],
    steps: [0, 1, 2, 2, 3, 4, 5, 6],
    what:
      "La même, commencée par le demi-ton. Elle contient la ♭9, la ♯9 et la ♯11 : c'est la gamme des dominantes 7♭9.",
  },
  {
    id: "par-tons",
    name: "Par tons",
    family: "symetriques",
    intervals: [0, 2, 4, 6, 8, 10],
    steps: [0, 1, 2, 3, 4, 6],
    what:
      "Six notes, six tons entiers — aucun demi-ton, donc aucune sensible, donc aucun repos. On flotte. C'est la gamme de l'accord augmenté.",
  },
];

export function scaleById(id: string): ScaleType {
  const scale = SCALES.find((candidate) => candidate.id === id);
  if (!scale) throw new Error(`Gamme inconnue : "${id}"`);
  return scale;
}

/** Les intervalles de la gamme majeure, en demi-tons — la règle qu'on compare. */
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

/**
 * La tonique d'une gamme, à partir de la tonalité choisie sur le cercle.
 *
 * Un mode se pose sur un degré du majeur : le dorien sur le 2e, donc mi dorien
 * pour ré majeur. Les autres gammes ne sont modes de rien — leur tonique est
 * simplement la note choisie.
 */
export function scaleTonic(key: Note, scale: ScaleType): Note {
  return scale.parentDegree === undefined
    ? key
    : majorScale(key)[scale.parentDegree];
}

/** Les notes d'une gamme, correctement orthographiées. */
export function scaleNotes(tonic: Note, scale: ScaleType): Note[] {
  return spell(tonic, scale.intervals, scale.steps);
}

/**
 * Le chiffrage des degrés : `1 2 ♭3 4 5 6 ♭7` pour le dorien.
 *
 * Rien n'est écrit en dur : on compare chaque note à ce qu'elle serait dans un
 * majeur, et on note l'écart. C'est ce qui rend une gamme lisible d'un coup
 * d'œil — le ♭3 du dorien saute aux yeux, et c'est lui qui le rend mineur.
 */
export function scaleDegrees(scale: ScaleType): string[] {
  return scale.intervals.map((interval, index) => {
    const step = scale.steps[index];
    const shift = mod(interval, 12) - MAJOR_INTERVALS[step];
    const sign =
      shift === 0 ? "" : shift > 0 ? "♯".repeat(shift) : "♭".repeat(-shift);
    return sign + (step + 1);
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
 * Même mécanique que pour les gammes : on compare l'intervalle à ce qu'il serait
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
export function scaleFormula(scale: ScaleType): string[] {
  const { intervals } = scale;
  return intervals.map((interval, index) => {
    const next = index === intervals.length - 1 ? 12 : intervals[index + 1];
    const step = next - interval;
    return step === 1 ? "½" : step === 2 ? "T" : step === 3 ? "1½" : `${step / 2}T`;
  });
}

/**
 * La tonalité dont un mode est issu — celle qui, sur son degré, produit
 * exactement la note voulue. Mi dorien vient de ré majeur, parce que le 2e degré
 * de ré majeur est un mi. Et l'orthographe suit : qui demande un Sol♭ lydien
 * obtient Ré♭ majeur, pas Do♯.
 *
 * Les gammes qui ne sont modes de rien n'ont pas de tonalité parente : elles ne
 * vivent pas sur le cercle. On les pose alors sur leur propre tonique.
 */
export function parentKeyOf(
  tonic: Note,
  scale: ScaleType,
): { index: number; key: Note } {
  const target = pitchClass(tonic);
  const { letter } = parseNote(tonic);

  let fallback: { index: number; key: Note } | undefined;

  for (const position of CIRCLE) {
    const spellings = [position.major, position.enharmonic?.major].filter(
      (candidate): candidate is Note => candidate !== undefined,
    );

    for (const key of spellings) {
      const found = scaleTonic(key, scale);
      if (pitchClass(found) !== target) continue;

      const candidate = { index: position.index, key };
      // La bonne orthographe est celle qui écrit la tonique avec sa lettre.
      if (parseNote(found).letter === letter) return candidate;
      fallback ??= candidate;
    }
  }

  if (!fallback) throw new Error(`Gamme introuvable : ${tonic} ${scale.name}`);
  return fallback;
}

/**
 * Les gammes qu'on peut jouer sur un accord.
 *
 * C'est le pont entre les deux moitiés de l'app. Un accord diatonique reçoit le
 * mode de son degré ; un accord sans degré — un altéré, un diminué 7 — reçoit la
 * gamme qui a été faite pour lui. C'est ce qui les rend enfin jouables.
 */
const CHORD_SCALES: Record<string, string[]> = {
  major: ["ionien", "lydien", "penta-majeure"],
  minor: ["dorien", "eolien", "penta-mineure"],
  dim: ["locrien", "dim-ton-demi"],
  aug: ["par-tons"],

  maj7: ["ionien", "lydien"],
  min7: ["dorien", "eolien", "penta-mineure"],
  dom7: ["mixolydien", "blues", "penta-majeure"],
  halfDim: ["locrien"],
  dim7: ["dim-ton-demi"],
  mmaj7: ["mineur-melodique", "mineur-harmonique"],

  sixth: ["ionien", "penta-majeure"],
  m6: ["dorien", "mineur-melodique"],
  sixNine: ["ionien", "penta-majeure"],
  m69: ["dorien"],

  sus2: ["mixolydien", "ionien"],
  sus4: ["mixolydien"],
  "7sus4": ["mixolydien"],

  add9: ["ionien", "lydien"],
  madd9: ["dorien"],
  "9": ["mixolydien", "lydien-dominant"],
  m9: ["dorien"],
  maj9: ["ionien", "lydien"],
  mmaj9: ["mineur-melodique"],
  "11": ["mixolydien"],
  m11: ["dorien"],
  maj11: ["ionien"],
  mmaj11: ["mineur-melodique"],
  "13": ["mixolydien", "lydien-dominant"],
  maj13: ["ionien", "lydien"],

  "7b5": ["lydien-dominant", "alteree"],
  aug7: ["alteree", "par-tons"],
  maj7b5: ["lydien"],
  "maj7#5": ["lydien-augmente"],
  mmaj7b5: ["mineur-harmonique"],
  "7b9": ["dim-demi-ton", "alteree"],
  "7#9": ["alteree", "dim-demi-ton"],
  "9b5": ["lydien-dominant", "alteree"],
  aug9: ["alteree"],
  "9#11": ["lydien-dominant"],
};

/** Les gammes qu'on peut jouer sur cet accord. */
export function scalesFor(type: ChordType): ScaleType[] {
  return (CHORD_SCALES[type.id] ?? []).map(scaleById);
}

/**
 * Le trajet inverse : les accords sur lesquels cette gamme se joue.
 *
 * C'est la réponse que cherche celui qui travaille une gamme — « bon, et je la
 * pose sur quoi ? ». Et pour les pentatoniques, la blues ou l'altérée, qui ne
 * sont modes de rien, c'est la seule qui vaille.
 */
export function chordsPlayableWith(scale: ScaleType): ChordType[] {
  return CHORD_TYPES.filter((type) =>
    (CHORD_SCALES[type.id] ?? []).includes(scale.id),
  );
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
