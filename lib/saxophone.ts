/**
 * Le saxophone : ses doigtés, et sa transposition.
 *
 * Deux choses le mettent à part de tout ce que l'app dessine par ailleurs.
 *
 * Il est **monophonique**. Il ne joue pas d'accord, donc il n'en a pas de
 * diagramme : un accord s'y arpège, note après note, et ce qu'on montre est la
 * suite des doigtés. Fabriquer un faux diagramme d'accord pour un vent serait
 * plus trompeur que de ne rien montrer.
 *
 * Il est **transpositeur**. L'alto est en mi♭ : un do écrit y sonne un mi♭, une
 * sixte majeure plus bas — la hauteur écrite vaut donc la hauteur réelle plus
 * neuf demi-tons. C'est le piège classique du vent, et c'est aussi le service
 * que l'app peut rendre : quand elle dit « ré majeur », le saxophoniste alto
 * doit lire « si majeur ». La conversion ne se fait pas en demi-tons à
 * l'aveugle mais par index de quinte, sans quoi un ré♭ réel s'écrirait la♯ au
 * lieu de si♭ — même hauteur, mauvaise lettre, et une armure impossible à lire.
 *
 * Le doigté, lui, est celui de **toute la famille**. Soprano, alto, ténor,
 * baryton : la mécanique est identique, seule la transposition change. Rien
 * dans cette table n'est propre à l'alto, d'où la transposition passée en
 * paramètre partout plutôt que codée en dur.
 *
 * ## D'où viennent les doigtés
 *
 * De trois tables recoupées, jamais d'une déduction : le *Woodwind Fingering
 * Guide* de Timothy Reichard (chart de base, première et deuxième octaves), les
 * *Doigtés pour le saxophone* de Rémi Biet, et la tablature de l'école A2M. Les
 * trois donnent exactement les mêmes doigtés principaux — y compris le détail
 * qui surprend, la clé de do grave (petit doigt droit) qu'on tient enfoncée
 * pour les quatre notes les plus graves.
 *
 * ## Ce qui n'y est pas : le suraigu
 *
 * Au-delà du fa♯6, les doigtés dépendent de l'instrument, du bec et du joueur.
 * Le Woodwind Fingering Guide en donne une trentaine pour le seul sol6, tous
 * assortis d'une réserve (« bon pour l'alto », « un peu bas », « stable à
 * partir du mezzo-forte »). Il n'existe pas de table sur laquelle s'appuyer :
 * on s'arrête au fa♯6 et on le dit. C'est le cas de la mandoline et du banjo —
 * un doigté manquant vaut mieux qu'un doigté faux.
 */

import {
  fifthsIndex,
  frenchName,
  noteFromFifths,
  pitch,
  pitchClass,
  type Note,
} from "./theory.ts";

/** Modulo qui reste positif, contrairement au % de JavaScript. */
function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Retire l'octave d'une note octaviée : « D#5 » → « D# ». */
function bare(note: Note): Note {
  return note.replace(/-?\d+$/, "");
}

/**
 * Octavie un nom de note pour qu'il tombe sur la hauteur voulue.
 *
 * Le calcul passe par `pitch` plutôt que par une division de la hauteur par 12 :
 * un si♭ et un la♯ ont la même hauteur mais pas la même lettre, et un do♭ change
 * même d'octave écrite. La lettre est donnée, on n'en déduit que le chiffre.
 */
function atPitch(name: Note, target: number): Note {
  return name + (target - pitch(`${name}0`)) / 12;
}

// --------------------------------------------------------------- La famille

export interface Saxophone {
  id: string;
  /** Le nom du membre de la famille : « Alto ». */
  name: string;
  /** La tonalité de l'instrument, telle qu'on la dit : « mi♭ ». */
  key: string;
  /** Ce qu'il faut ajouter à une hauteur réelle pour obtenir la hauteur écrite. */
  transpose: number;
  /** L'écart entre ce qu'on lit et ce qu'on entend, en toutes lettres. */
  sounds: string;
}

/** Ce qu'il faut ajouter à une hauteur réelle pour obtenir la hauteur écrite.
 *  L'alto est en mi♭ : +9. Le ténor en si♭ : +14. */
export const ALTO_TRANSPOSE = 9;

/**
 * Les quatre saxophones courants.
 *
 * Ils partagent la même table de doigtés : seule la ligne `transpose` les
 * distingue. Les deux en mi♭ (alto et baryton) écrivent d'ailleurs exactement
 * les mêmes notes — le baryton sonne simplement une octave plus bas.
 */
export const SAXOPHONES: Saxophone[] = [
  {
    id: "soprano",
    name: "Soprano",
    key: "si♭",
    transpose: 2,
    sounds: "une seconde majeure plus bas",
  },
  {
    id: "alto",
    name: "Alto",
    key: "mi♭",
    transpose: ALTO_TRANSPOSE,
    sounds: "une sixte majeure plus bas",
  },
  {
    id: "tenor",
    name: "Ténor",
    key: "si♭",
    transpose: 14,
    sounds: "une neuvième majeure plus bas",
  },
  {
    id: "baryton",
    name: "Baryton",
    key: "mi♭",
    transpose: 21,
    sounds: "une treizième majeure plus bas",
  },
];

/** Le saxophone qui transpose ainsi, quand c'en est un que l'on connaît. */
export function saxophoneFor(transpose: number): Saxophone | undefined {
  return SAXOPHONES.find((sax) => sax.transpose === transpose);
}

// ------------------------------------------------------------- Les clés

/**
 * Les clés, nommées comme un saxophoniste les nomme.
 *
 * Six trous principaux (trois par main), la clé d'octave au pouce gauche, les
 * deux tables des petits doigts, les clés de côté à droite, les clés de paume
 * à gauche, et les deux clés que l'index gauche attrape en roulant — le si♭
 * *bis* et le fa de devant.
 */
export type SaxKey =
  | "octave"
  | "palmEb"
  | "palmD"
  | "palmF"
  | "frontF"
  | "left1"
  | "bis"
  | "left2"
  | "left3"
  | "tableGsharp"
  | "tableCsharp"
  | "tableB"
  | "tableBb"
  | "highFsharp"
  | "sideE"
  | "sideC"
  | "sideBb"
  | "right1"
  | "sideFsharp"
  | "right2"
  | "right3"
  | "tableC"
  | "tableEb";

export type SaxKeyGroup =
  | "octave"
  | "paume"
  | "gauche"
  | "table-gauche"
  | "droite"
  | "cote"
  | "table-droite";

export interface SaxKeyInfo {
  /** Le nom de la clé, en clair — c'est lui qu'un lecteur d'écran énonce. */
  label: string;
  group: SaxKeyGroup;
  /**
   * Le doigt qui la commande, quand il ne fait aucun doute.
   *
   * Les deux clés de fa♯ n'en ont pas : selon le modèle et selon l'école, la
   * clé de côté se prend du majeur ou de l'annulaire, et la clé de fa♯ aigu est
   * tantôt donnée à l'index droit, tantôt à l'annulaire. On ne tranche pas ce
   * qu'on n'a pas pu vérifier.
   */
  finger?: string;
}

/**
 * Les clés, de haut en bas de l'instrument.
 *
 * L'ordre n'est pas décoratif : c'est celui dans lequel les clés sont énoncées
 * à voix haute, et il suit le tube du bec au pavillon. Un doigté lu dans le
 * désordre est illisible.
 */
export const SAX_KEYS: Record<SaxKey, SaxKeyInfo> = {
  octave: { label: "clé d'octave", group: "octave", finger: "pouce gauche" },
  palmEb: { label: "palme de mi♭", group: "paume", finger: "paume gauche" },
  palmD: { label: "palme de ré", group: "paume", finger: "paume gauche" },
  palmF: { label: "palme de fa", group: "paume", finger: "paume gauche" },
  frontF: { label: "fa de devant", group: "gauche", finger: "index gauche" },
  left1: { label: "index gauche", group: "gauche", finger: "index gauche" },
  bis: { label: "si♭ bis", group: "gauche", finger: "index gauche" },
  left2: { label: "majeur gauche", group: "gauche", finger: "majeur gauche" },
  left3: {
    label: "annulaire gauche",
    group: "gauche",
    finger: "annulaire gauche",
  },
  tableGsharp: {
    label: "sol♯",
    group: "table-gauche",
    finger: "auriculaire gauche",
  },
  tableCsharp: {
    label: "do♯ grave",
    group: "table-gauche",
    finger: "auriculaire gauche",
  },
  tableB: {
    label: "si grave",
    group: "table-gauche",
    finger: "auriculaire gauche",
  },
  tableBb: {
    label: "si♭ grave",
    group: "table-gauche",
    finger: "auriculaire gauche",
  },
  highFsharp: { label: "fa♯ aigu", group: "cote" },
  sideE: { label: "mi de côté", group: "cote", finger: "index droit" },
  sideC: { label: "do de côté", group: "cote", finger: "index droit" },
  sideBb: { label: "si♭ de côté", group: "cote", finger: "index droit" },
  right1: { label: "index droit", group: "droite", finger: "index droit" },
  sideFsharp: { label: "fa♯ de côté", group: "cote" },
  right2: { label: "majeur droit", group: "droite", finger: "majeur droit" },
  right3: {
    label: "annulaire droit",
    group: "droite",
    finger: "annulaire droit",
  },
  tableC: {
    label: "do grave",
    group: "table-droite",
    finger: "auriculaire droit",
  },
  tableEb: {
    label: "mi♭ grave",
    group: "table-droite",
    finger: "auriculaire droit",
  },
};

/** Les clés dans l'ordre du tube — celui de `SAX_KEYS`. */
export const KEY_ORDER = Object.keys(SAX_KEYS) as SaxKey[];

/** Les six trous principaux, ceux que les doigts bouchent directement. */
export const MAIN_KEYS: SaxKey[] = [
  "left1",
  "left2",
  "left3",
  "right1",
  "right2",
  "right3",
];

// -------------------------------------------------------- Les doigtés

export interface SaxFingering {
  /** La note écrite, octaviée : « C4 ». */
  written: Note;
  /** Les clés enfoncées. */
  keys: SaxKey[];
  /** Le nom du doigté quand ce n'est pas le principal : « si♭ bis ». */
  name?: string;
  /** Un mot quand le doigté mérite une explication. */
  what?: string;
}

/** Un doigté avant qu'on sache à quelle note écrite il s'applique. */
type Keys = Omit<SaxFingering, "written">;

const LEFT: SaxKey[] = ["left1", "left2", "left3"];
const RIGHT: SaxKey[] = ["right1", "right2", "right3"];
/** Les six doigts posés : le point de départ de tout le registre grave. */
const STACK: SaxKey[] = [...LEFT, ...RIGHT];

/**
 * Le registre grave, du si♭ au do♯ — la seule partie qu'il faut vraiment saisir.
 *
 * Tout le reste en découle : au-dessus du ré médium, le saxophone octavie, et le
 * doigté est celui de l'octave inférieure augmenté de la clé d'octave. C'est
 * pour ça qu'on ne recopie pas la deuxième octave — une table recopiée est une
 * table où l'on se trompe.
 */
const LOW_REGISTER: [Note, Keys[]][] = [
  // Les quatre plus graves gardent la clé de do grave enfoncée sous le petit
  // doigt droit : les trous du pavillon sont ouverts au repos, il faut les
  // refermer un par un pour descendre.
  [
    "Bb3",
    [{ keys: [...STACK, "tableC", "tableBb"], what: "tous les trous fermés" }],
  ],
  ["B3", [{ keys: [...STACK, "tableC", "tableB"] }]],
  ["C4", [{ keys: [...STACK, "tableC"] }]],
  ["C#4", [{ keys: [...STACK, "tableC", "tableCsharp"] }]],

  ["D4", [{ keys: [...STACK] }]],
  // Le mi♭ monte d'un demi-ton en *ouvrant* un trou du bocal : c'est l'une des
  // trois clés (avec le do♯ et le sol♯) qui débouchent au lieu de boucher.
  ["Eb4", [{ keys: [...STACK, "tableEb"] }]],
  ["E4", [{ keys: [...LEFT, "right1", "right2"] }]],
  ["F4", [{ keys: [...LEFT, "right1"] }]],
  [
    "F#4",
    [
      // La fourche : le majeur droit referme un trou *sous* un trou resté
      // ouvert, ce qui abaisse le sol d'un demi-ton. C'est le seul endroit du
      // grave où les doigts ne se posent pas dans l'ordre.
      {
        keys: [...LEFT, "right2"],
        what: "la fourche : un trou refermé sous un trou ouvert",
      },
      {
        keys: [...LEFT, "right1", "sideFsharp"],
        name: "fa♯ de côté",
        what: "pour les enchaînements chromatiques avec le fa",
      },
    ],
  ],
  ["G4", [{ keys: [...LEFT] }]],
  ["G#4", [{ keys: [...LEFT, "tableGsharp"] }]],
  ["A4", [{ keys: ["left1", "left2"] }]],
  [
    "Bb4",
    [
      { keys: ["left1", "left2", "sideBb"] },
      // L'index roule d'une clé à l'autre sans quitter son trou : imbattable
      // dans les tonalités à bémols, impraticable dès qu'un si bécarre passe.
      {
        keys: ["left1", "bis"],
        name: "si♭ bis",
        what: "dans les passages sans si bécarre",
      },
      {
        keys: ["left1", "right1"],
        name: "si♭ un et un",
        what: "s'enchaîne avec le fa, main droite en place",
      },
    ],
  ],
  ["B4", [{ keys: ["left1"] }]],
  [
    "C5",
    [
      { keys: ["left2"] },
      {
        keys: ["left1", "sideC"],
        name: "do de côté",
        what: "pour les enchaînements chromatiques avec le si",
      },
    ],
  ],
  ["C#5", [{ keys: [], what: "tous les trous ouverts" }]],
];

/**
 * Le registre de paume, du ré au fa♯ aigus.
 *
 * Ici la règle d'octave ne s'applique plus : on ne referme plus de trous, on
 * ouvre les derniers qui restaient fermés, et les doigtés n'ont plus rien à
 * voir avec ceux du grave. C'est aussi là que s'arrête ce qu'on sait — au-delà
 * du fa♯6 commence le suraigu, et sa table n'existe pas.
 */
const PALM_REGISTER: [Note, Keys[]][] = [
  ["D6", [{ keys: ["octave", "palmD"] }]],
  ["Eb6", [{ keys: ["octave", "palmEb", "palmD"] }]],
  [
    "E6",
    [
      { keys: ["octave", "palmEb", "palmD", "sideE"] },
      {
        keys: ["octave", "frontF", "left2", "left3"],
        name: "mi de devant",
        what: "moins stable, commode en venant du do aigu",
      },
    ],
  ],
  [
    "F6",
    [
      { keys: ["octave", "palmEb", "palmD", "palmF", "sideE"] },
      // Le fa de devant est aussi la porte d'entrée du suraigu : presque tous
      // les doigtés au-delà du fa♯6 partent de là. Raison de plus pour le
      // montrer — et pour s'arrêter juste après.
      {
        keys: ["octave", "frontF", "left2"],
        name: "fa de devant",
        what: "moins stable, commode en venant du do aigu",
      },
    ],
  ],
  [
    "F#6",
    [
      {
        keys: ["octave", "palmEb", "palmD", "palmF", "sideE", "highFsharp"],
        // Les saxophones anciens n'ont pas cette clé : sur eux, la tessiture
        // s'arrête un demi-ton plus bas.
        what: "demande la clé de fa♯ aigu",
      },
      {
        keys: ["octave", "frontF", "left2", "highFsharp"],
        name: "fa♯ de devant",
      },
    ],
  ],
];

/** La tessiture écrite, et ce qu'elle donne en son réel. */
export const WRITTEN_RANGE: { lowest: Note; highest: Note } = {
  lowest: "Bb3",
  highest: "F#6",
};

const LOWEST = pitch(WRITTEN_RANGE.lowest);
const HIGHEST = pitch(WRITTEN_RANGE.highest);

/** Le ré médium : la première note où la clé d'octave prend le relais. */
const OCTAVE_FROM = pitch("D5");

/** Range les clés dans l'ordre du tube, pour qu'un doigté se lise toujours pareil. */
function order(keys: SaxKey[]): SaxKey[] {
  return KEY_ORDER.filter((key) => keys.includes(key));
}

/**
 * La table, indexée par **hauteur** et non par nom.
 *
 * Un ré♯ et un mi♭ se jouent du même doigt : indexer par la hauteur évite d'avoir
 * à recopier chaque note sous ses deux orthographes, et fait tomber juste les
 * notes exotiques qu'une transposition finit toujours par produire.
 */
const TABLE = new Map<number, Keys[]>();

for (const [written, fingerings] of LOW_REGISTER) {
  const low = pitch(written);
  TABLE.set(
    low,
    fingerings.map((f) => ({ ...f, keys: order(f.keys) })),
  );

  // Le grave descend quatre notes plus bas que le point où le saxophone
  // octavie : le si♭, le si, le do et le do♯ n'ont donc pas de jumelle à
  // l'octave, et c'est le seul endroit où la règle ne s'applique pas.
  if (low + 12 >= OCTAVE_FROM) {
    TABLE.set(
      low + 12,
      fingerings.map((f) => ({ ...f, keys: order([...f.keys, "octave"]) })),
    );
  }
}

for (const [written, fingerings] of PALM_REGISTER) {
  TABLE.set(
    pitch(written),
    fingerings.map((f) => ({ ...f, keys: order(f.keys) })),
  );
}

/** Les doigtés d'une note écrite, le principal d'abord. Vide hors tessiture. */
export function fingeringsFor(written: Note): SaxFingering[] {
  return (TABLE.get(pitch(written)) ?? []).map((fingering) => ({
    ...fingering,
    // On rend la note telle qu'elle a été demandée : un saxophoniste qui lit un
    // ré♯ ne veut pas se voir répondre « mi♭ », même si c'est la même clé.
    written,
  }));
}

/** Cette note écrite tombe-t-elle dans la tessiture ? */
export function inWrittenRange(written: Note): boolean {
  const p = pitch(written);
  return p >= LOWEST && p <= HIGHEST;
}

// ---------------------------------------------------------- La transposition

/**
 * La transposition, comptée en quintes plutôt qu'en demi-tons.
 *
 * C'est ce qui donne la bonne lettre. Neuf demi-tons vers le haut, ce sont trois
 * quintes : un ré♭ réel devient un si♭ écrit, et non un la♯. Les deux sonnent
 * pareil, mais un seul se lit — l'autre traînerait une armure de dix dièses.
 *
 * Sept quintes valent un demi-ton (7 × 7 = 49 ≡ 1 mod 12), donc l'inverse de
 * l'un est l'autre : le nombre de quintes se retrouve en multipliant les
 * demi-tons par sept. On garde le représentant le plus proche de zéro, celui
 * qui donne l'orthographe la plus simple.
 */
function fifthsFor(transpose: number): number {
  const fifths = mod(7 * transpose, 12);
  return fifths > 6 ? fifths - 12 : fifths;
}

/** L'orthographe écrite d'une note réelle, sans son octave : ré♭ → si♭. */
export function writtenSpelling(concert: Note, transpose: number): Note {
  return noteFromFifths(fifthsIndex(bare(concert)) + fifthsFor(transpose));
}

/** Le trajet inverse : l'orthographe réelle d'une note écrite. */
export function concertSpelling(written: Note, transpose: number): Note {
  return noteFromFifths(fifthsIndex(bare(written)) - fifthsFor(transpose));
}

/** La note réelle que fait sonner une note écrite octaviée : « B4 » → « D4 ». */
export function concertNoteFor(written: Note, transpose: number): Note {
  return atPitch(
    concertSpelling(written, transpose),
    pitch(written) - transpose,
  );
}

/** L'inverse, quand on sait déjà à quelle octave écrite on veut la note. */
export function writtenNoteFor(concert: Note, transpose: number): Note {
  return atPitch(
    writtenSpelling(concert, transpose),
    pitch(concert) + transpose,
  );
}

/** Les notes écrites, dans la tessiture, qui font sonner cette note réelle.
 *  Une classe de hauteur revient à chaque octave : elles sont rendues du grave
 *  à l'aigu. */
export function writtenNotesFor(concert: Note, transpose: number): Note[] {
  const name = writtenSpelling(concert, transpose);
  const wanted = mod(pitchClass(bare(concert)) + transpose, 12);

  const notes: Note[] = [];
  for (let p = LOWEST; p <= HIGHEST; p++) {
    if (mod(p, 12) === wanted) notes.push(atPitch(name, p));
  }
  return notes;
}

/** Ce que la tessiture écrite donne en son réel, pour une transposition donnée. */
export function concertRange(transpose: number): {
  lowest: Note;
  highest: Note;
} {
  return {
    lowest: concertNoteFor(WRITTEN_RANGE.lowest, transpose),
    highest: concertNoteFor(WRITTEN_RANGE.highest, transpose),
  };
}

// ----------------------------------------------------------------- L'arpège

export interface ArpeggioStep {
  /** La note réelle demandée, telle quelle. */
  note: Note;
  /** La note réelle placée, octaviée. Absente si rien ne tombe dans la tessiture. */
  concert?: Note;
  /** La note écrite correspondante, octaviée. */
  written?: Note;
  /** Ses doigtés, le principal d'abord. */
  fingerings: SaxFingering[];
}

/**
 * Le la écrit : le milieu de l'instrument, et le point de départ par défaut.
 *
 * Il laisse une octave et une sixte au-dessus, de quoi monter un accord de
 * treizième sans sortir par le haut.
 */
const DEFAULT_FLOOR = pitch("A4");

/**
 * Place une suite de notes réelles en montant, à partir d'un plancher écrit.
 * Rend la hauteur écrite de chacune, ou `undefined` si la tessiture s'arrête
 * avant.
 */
function place(
  notes: Note[],
  transpose: number,
  floor: number,
): (number | undefined)[] {
  let previous = floor - 1;

  return notes.map((note) => {
    const wanted = mod(pitchClass(bare(note)) + transpose, 12);
    let p = previous + 1;
    while (p <= HIGHEST && mod(p, 12) !== wanted) p++;
    if (p > HIGHEST) return undefined;
    previous = p;
    return p;
  });
}

/**
 * Un accord, arpégé : les mêmes notes, mais l'une après l'autre en montant.
 *
 * C'est la seule façon honnête de montrer un accord sur un instrument qui n'en
 * joue pas. Si l'arpège sort par le haut, on le redescend d'une octave plutôt
 * que de le tronquer : un saxophoniste le joue là où il tient.
 */
export function arpeggio(
  notes: Note[],
  transpose: number,
  from?: Note,
): ArpeggioStep[] {
  // Une note sans octave ne dit rien du registre : on la laisse tomber plutôt
  // que de deviner à sa place.
  const asked =
    from !== undefined && /\d/.test(from)
      ? pitch(from) + transpose
      : DEFAULT_FLOOR;
  let floor = Math.min(Math.max(asked, LOWEST), HIGHEST);

  let placed = place(notes, transpose, floor);

  /*
   * On redescend d'octave en octave tant que l'arpège sort par le haut — et le
   * dernier essai part de la note la plus grave de l'instrument, quitte à ce
   * qu'il ne soit pas un multiple d'octave.
   *
   * Sans ce dernier cran, un accord de treizième se déclarait « hors de la
   * tessiture » alors qu'il y tient : depuis le la écrit, un Si majeur 13 sort
   * par le haut, mais une octave plus bas il rentre entièrement — et la
   * descente s'arrêtait juste avant, faute de douze demi-tons disponibles.
   * Annoncer injouable ce qui se joue est la seule erreur que cet écran n'a
   * pas le droit de faire.
   */
  while (placed.includes(undefined) && floor > LOWEST) {
    floor = Math.max(floor - 12, LOWEST);
    placed = place(notes, transpose, floor);
  }

  return notes.map((note, index) => {
    const p = placed[index];
    if (p === undefined) return { note, fingerings: [] };

    const written = atPitch(writtenSpelling(note, transpose), p);
    return {
      note,
      concert: atPitch(bare(note), p - transpose),
      written,
      fingerings: fingeringsFor(written),
    };
  });
}

// ------------------------------------------------------------ Le dire à voix

/** Les clés enfoncées, en toutes lettres. */
export function describeKeys(keys: SaxKey[]): string {
  if (keys.length === 0) return "aucune clé, tous les trous ouverts";
  return order(keys)
    .map((key) => SAX_KEYS[key].label)
    .join(", ");
}

/**
 * Le doigté entier, pour un lecteur d'écran : « Si écrit, ré réel : index
 * gauche ». Les deux hauteurs sont nommées, et nommées comme telles — un vent
 * qui ne sait plus laquelle il lit joue faux.
 */
export function describeFingering(
  fingering: SaxFingering,
  transpose: number,
): string {
  const written = frenchName(bare(fingering.written));
  const concert = frenchName(
    bare(concertNoteFor(fingering.written, transpose)),
  );
  const name = fingering.name ? ` (${fingering.name})` : "";
  const keys = describeKeys(fingering.keys);
  return `${written[0].toUpperCase()}${written.slice(1)} écrit, ${concert} réel${name} : ${keys}`;
}
