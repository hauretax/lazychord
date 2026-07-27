/**
 * Les directions : depuis un accord, où aller — et pourquoi.
 *
 * Une liste d'accords ne sert à rien. Ce qui manque à celui qui compose, ce
 * n'est pas de savoir *quoi* jouer après, c'est de savoir *ce que ça fait*. Une
 * direction est donc toujours une destination **et** une raison, jamais l'une
 * sans l'autre.
 *
 * Rien n'est écrit en dur, ou presque. Les familles de repos, de départ et de
 * tension sortent des `DEGREES` de `theory.ts` ; la suite attestée se lit dans
 * les `PROGRESSIONS` ; les dominantes secondaires se calculent d'une quinte ;
 * et les emprunts au mineur parallèle sont, tout simplement, les accords d'une
 * tonalité majeure de plus — celle qui vit trois quintes en dessous.
 *
 * La règle qui tient tout le fichier : **un accord qui n'est pas dans la
 * tonalité est annoncé comme tel.** Une app de référence peut proposer un
 * emprunt ; elle ne peut pas laisser croire qu'il est diatonique.
 */
import { PROGRESSIONS } from "./progressions.ts";
import {
  DEGREES,
  chordNotes,
  chordTypeById,
  diatonicChords,
  fifthsIndex,
  formatNote,
  noteFromFifths,
  pitchClass,
  type Chord,
  type ChordSize,
  type ChordType,
  type DegreeRole,
  type Note,
} from "./theory.ts";

/** Un accord posé : sa fondamentale et sa nature. Tout le reste se recalcule. */
export interface ChordRef {
  root: Note;
  type: ChordType;
}

/** Les six façons de bouger. */
export type MoveId =
  "suite" | "rentrer" | "tendre" | "eloigner" | "secondaire" | "emprunt";

export interface Move {
  id: MoveId;
  /** Le nom du mouvement, tel qu'on l'affiche. */
  label: string;
  /** Ce que la famille entière fait, en une phrase. */
  what: string;
}

/**
 * Les familles, dans l'ordre où on les propose : du plus attesté au plus
 * aventureux.
 *
 * Ce que les grilles connues font passe donc **devant** ce que la théorie
 * autorise. C'est l'ordre dans lequel on compose vraiment — on cite avant
 * d'inventer — et c'est aussi ce qui décide quelle famille explique un accord
 * réclamé par plusieurs (voir la déduplication de `directionsFrom`).
 */
export const MOVES: Move[] = [
  {
    id: "suite",
    label: "La suite",
    what: "Ce que les enchaînements courants mettent juste après cet accord.",
  },
  {
    id: "rentrer",
    label: "Rentrer",
    what: "Vers le repos : la phrase se referme, on revient à la maison.",
  },
  {
    id: "tendre",
    label: "Tendre",
    what: "Vers la dominante : ça tire, et il faudra résoudre.",
  },
  {
    id: "eloigner",
    label: "S'éloigner",
    what: "On quitte la maison sans rien trancher. Le grand large.",
  },
  {
    id: "secondaire",
    label: "La dominante secondaire",
    what: "Le V d'un autre degré. Il sort de la tonalité — et c'est justement ce qui le rend fort.",
  },
  {
    id: "emprunt",
    label: "L'emprunt",
    what: "Venu du mineur parallèle : la couleur qui manque à une tonalité majeure.",
  },
];

export function moveById(id: MoveId): Move {
  const move = MOVES.find((candidate) => candidate.id === id);
  if (!move) throw new Error(`Mouvement inconnu : ${id}`);
  return move;
}

export interface Direction {
  root: Note;
  type: ChordType;
  /** Le nom affichable : « Sol7 ». */
  symbol: string;
  /** Le chiffrage dans la tonalité : « ii », « V/vi », « ♭VII ». */
  figure: string;
  move: MoveId;
  /** Ce que ça fait à l'oreille, en une phrase. */
  what: string;
  /** Faux dès que l'accord sort de la tonalité. Jamais passé sous silence. */
  diatonic: boolean;
  /** Le degré occupé, quand l'accord est bien dans la tonalité. */
  degree?: number;
  /** Repos, départ ou tension — la couleur que l'affichage reprend. */
  role?: DegreeRole;
}

/** Où un accord se tient dans une tonalité, et ce qu'il y fait. */
export interface Placement {
  /** Le chiffrage : « ii », « V/vi », « ♭VII ». Vide s'il n'a aucun rôle ici. */
  figure: string;
  degree?: number;
  role?: DegreeRole;
  diatonic: boolean;
  /** Ce que l'accord fait dans cette tonalité, en une phrase. */
  what: string;
  /**
   * Là où il appelle, quand il n'a pas de degré mais une destination : une
   * dominante secondaire veut sa cible, un emprunt veut sa résolution.
   */
  next?: { degree: number; what: string };
}

/** Le nom affichable d'un accord : « Sol7 », « Fa♯m7♭5 ». */
export function chordSymbol(chord: ChordRef): string {
  return formatNote(chord.root) + chord.type.suffix;
}

/** Triade ou septième : la taille se lit dans le type, pas ailleurs. */
export function chordSize(type: ChordType): ChordSize {
  return type.intervals.length >= 4 ? 4 : 3;
}

/**
 * Le degré qu'un accord occupe dans une tonalité, s'il en occupe un.
 *
 * On compare les hauteurs et non les noms : un Fa♯ et un Sol♭ sont le même
 * degré, même quand l'utilisateur les a écrits autrement que la tonalité.
 */
export function degreeOf(tonic: Note, chord: ChordRef): number | undefined {
  const chords = diatonicChords(tonic, chordSize(chord.type));
  const degree = chords.findIndex(
    (candidate) =>
      candidate.type.id === chord.type.id &&
      pitchClass(candidate.root) === pitchClass(chord.root),
  );
  return degree === -1 ? undefined : degree;
}

/**
 * La tonalité majeure qui écrit le mineur parallèle : do mineur, ce sont les
 * notes de mi♭ majeur, trois quintes sous do.
 *
 * C'est ce détour qui évite d'écrire les emprunts à la main : les sept accords
 * du mineur parallèle sont ceux d'une tonalité majeure de plus, et
 * `diatonicChords` sait déjà les orthographier.
 *
 * Le repli à douze quintes n'est pas un confort : le mineur parallèle de do♭
 * s'écrit, à la lettre, mi double bémol majeur — une gamme en doubles bémols,
 * illisible et introuvable sur un manche. Douze quintes plus loin, c'est la
 * même, en ré.
 */
export function parallelMinorKey(tonic: Note): Note {
  const fifths = fifthsIndex(tonic) - 3;
  return noteFromFifths(fifths < -7 ? fifths + 12 : fifths);
}

/**
 * Ce que les sept accords du mineur parallèle deviennent, lus depuis le majeur.
 *
 * Do mineur, ce sont les notes de mi♭ majeur : son I (Mi♭) est donc le ♭III de
 * do, son ii (Fam) le iv, son V (Si♭) le ♭VII. Cette suite-là ne dépend d'aucune
 * tonalité — c'est la même dans les douze.
 */
const BORROWED_FIGURES = ["♭III", "iv", "v", "♭VI", "♭VII", "i", "ii°"];

/**
 * Les emprunts qu'on propose, rangés du plus utile au plus rare, avec leur
 * raison d'être et l'endroit où l'oreille les attend ensuite.
 *
 * Le v mineur, le i et le ii° du mineur parallèle existent aussi, mais ils
 * délogent la tonalité au lieu de la colorer : on ne les propose pas.
 */
const BORROWED: {
  /** Le degré occupé dans la tonalité du mineur parallèle. */
  source: number;
  what: string;
  /** Le degré du majeur sur lequel il se referme. */
  next: number;
  nextWhy: string;
}[] = [
  {
    source: 1,
    what: "Le iv mineur : la cadence plagale assombrie, l'accord qui fait fondre un refrain.",
    next: 0,
    nextWhy:
      "Le iv appelle le I — c'est l'« amen » des hymnes, en plus triste.",
  },
  {
    source: 4,
    what: "Il descend d'un ton et retombe sur le I sans passer par la sensible : le majeur qui refuse de trancher.",
    next: 0,
    nextWhy: "Le ♭VII retombe sur le I d'un simple pas descendant.",
  },
  {
    source: 3,
    what: "Un pas de côté vers le sombre, juste avant de retendre.",
    next: 4,
    nextWhy: "Le ♭VI descend d'un demi-ton sur le V, et la tension revient.",
  },
  {
    source: 0,
    what: "La tierce du mineur posée sur un majeur : la couleur du rock et de la soul.",
    next: 3,
    nextWhy: "Après un ♭III, le IV rouvre la porte de la tonalité.",
  },
];

/**
 * Une fondamentale qu'on peut écrire sans double altération.
 *
 * Le V du iii de fa♯ majeur est, à la lettre, un Mi♯7 : sa tierce s'écrit alors
 * sol double dièse. C'est juste, et illisible — et aucun musicien ne l'écrit
 * comme ça. Douze quintes plus loin, la même note s'appelle Fa, et l'accord
 * entier tient en une altération.
 *
 * On ne bascule que si l'orthographe littérale débordait : dans les onze autres
 * tonalités, la théorie garde le dernier mot.
 */
function readable(root: Note, type: ChordType): Note {
  if (!doubled(root, type)) return root;
  const fifths = fifthsIndex(root);
  const other = noteFromFifths(fifths > 0 ? fifths - 12 : fifths + 12);
  return doubled(other, type) ? root : other;
}

/** L'accord réclame-t-il une double altération pour s'écrire ? */
function doubled(root: Note, type: ChordType): boolean {
  return chordNotes(root, type).some((note) => note.length > 2);
}

function fromDegree(
  chords: Chord[],
  degree: number,
  move: MoveId,
  what: string,
): Direction {
  const chord = chords[degree];
  return {
    root: chord.root,
    type: chord.type,
    symbol: chord.symbol,
    figure: chord.roman,
    move,
    what,
    diatonic: true,
    degree,
    role: DEGREES[degree].role,
  };
}

/** Les degrés d'un même rôle : le repos, le départ, la tension. */
function byRole(chords: Chord[], role: DegreeRole, move: MoveId): Direction[] {
  return DEGREES.flatMap((meaning, degree) =>
    meaning.role === role
      ? [fromDegree(chords, degree, move, meaning.what)]
      : [],
  );
}

/**
 * Ce que les progressions attestées mettent après ce degré.
 *
 * Une progression tourne en boucle : son dernier accord ramène au premier, et
 * c'est précisément ce qui en fait une grille plutôt qu'une phrase. On lit donc
 * le successeur en bouclant, et on laisse tomber un degré qui se suivrait
 * lui-même.
 *
 * Les destinations sortent classées par nombre de progressions qui les
 * attestent : ce que trois grilles font est un meilleur conseil que ce qu'une
 * seule fait. Et on n'en garde que trois — depuis le I, les progressions
 * connues mènent aux cinq autres degrés, ce qui reviendrait à dire « va où tu
 * veux » et viderait au passage les familles suivantes de leur substance.
 */
const ATTESTED_KEPT = 3;

function attested(chords: Chord[], degree: number): Direction[] {
  const after = new Map<number, string[]>();

  for (const progression of PROGRESSIONS) {
    progression.degrees.forEach((current, index) => {
      if (current !== degree) return;
      const next =
        progression.degrees[(index + 1) % progression.degrees.length];
      if (next === degree) return;
      const names = after.get(next) ?? [];
      if (!names.includes(progression.name)) names.push(progression.name);
      after.set(next, names);
    });
  }

  return [...after]
    .sort(([, a], [, b]) => b.length - a.length)
    .slice(0, ATTESTED_KEPT)
    .map(([next, names]) => {
      const cited = names.slice(0, 2);
      const quoted = cited.map((name) => `« ${name} »`).join(" et ");
      const verb = cited.length > 1 ? "mettent" : "met";
      return fromDegree(
        chords,
        next,
        "suite",
        `Ce que ${quoted} ${verb} après le ${chords[degree].roman}.`,
      );
    });
}

/**
 * Les dominantes secondaires : le V d'un degré qui n'est pas le I.
 *
 * Une quinte au-dessus de la cible, soit un cran de plus sur le cercle — c'est
 * ce qui donne du même geste la bonne fondamentale et la bonne orthographe.
 *
 * Le vii° n'en reçoit pas : sa quinte est diminuée, il ne peut pas se faire
 * passer pour une tonique le temps d'un accord. Et le V du I, c'est le V.
 */
function secondaryDominants(
  tonic: Note,
  size: ChordSize,
  chords: Chord[],
): Direction[] {
  const type = chordTypeById(size === 4 ? "dom7" : "major");

  return [1, 2, 3, 4, 5]
    .map((degree) => {
      const target = chords[degree];
      const root = readable(noteFromFifths(fifthsIndex(target.root) + 1), type);
      return {
        root,
        type,
        symbol: chordSymbol({ root, type }),
        figure: `V/${target.roman}`,
        move: "secondaire" as const,
        what: `La dominante de ${target.symbol} : elle le fait sonner comme une tonique, le temps d'un accord.`,
        diatonic: false,
      };
    })
    .filter((direction) => degreeOf(tonic, direction) === undefined);
}

/**
 * Les emprunts au mineur parallèle.
 *
 * Ils ne se calculent pas : ils se lisent, dans une autre tonalité majeure. Le
 * filtre final n'est pas décoratif — à trois sons, le V du IV *est* le I, et
 * une direction annoncée « hors tonalité » qui s'avère diatonique serait un
 * mensonge de plus dans une app censée l'éviter.
 */
function borrowings(tonic: Note, size: ChordSize): Direction[] {
  const parallel = diatonicChords(parallelMinorKey(tonic), size);

  return BORROWED.map(({ source, what }) => {
    const chord = parallel[source];
    const root = readable(chord.root, chord.type);
    return {
      root,
      type: chord.type,
      symbol: chordSymbol({ root, type: chord.type }),
      figure: BORROWED_FIGURES[source],
      move: "emprunt" as const,
      what,
      diatonic: false,
    };
  }).filter((direction) => degreeOf(tonic, direction) === undefined);
}

/**
 * Où cet accord se tient dans cette tonalité.
 *
 * L'ordre des questions n'est pas indifférent : on demande d'abord un degré, et
 * ce n'est qu'à défaut qu'on cherche une dominante secondaire ou un emprunt. Le
 * Do de do majeur est le I, même s'il est aussi, formellement, le V du IV — un
 * accord se lit d'abord par la place qu'il occupe.
 */
export function placeIn(tonic: Note, chord: ChordRef): Placement {
  const degree = degreeOf(tonic, chord);
  if (degree !== undefined) {
    return {
      figure: diatonicChords(tonic, chordSize(chord.type))[degree].roman,
      degree,
      role: DEGREES[degree].role,
      diatonic: true,
      what: DEGREES[degree].what,
    };
  }

  const size = chordSize(chord.type);
  const chords = diatonicChords(tonic, size);

  const dominant = secondaryDominants(tonic, size, chords).find((candidate) =>
    same(candidate, chord),
  );
  if (dominant) {
    // Le chiffrage porte le degré visé : « V/vi » se lit « le V de vi ».
    const target = chords.findIndex(
      (candidate) => candidate.roman === dominant.figure.slice(2),
    );
    return {
      figure: dominant.figure,
      diatonic: false,
      what: dominant.what,
      next:
        target === -1
          ? undefined
          : {
              degree: target,
              what: `Il a annoncé ${chords[target].symbol} : c'est là qu'on l'attend.`,
            },
    };
  }

  const parallel = diatonicChords(parallelMinorKey(tonic), size);
  for (const { source, what, next, nextWhy } of BORROWED) {
    const borrowed = parallel[source];
    const root = readable(borrowed.root, borrowed.type);
    if (!same({ root, type: borrowed.type }, chord)) continue;
    return {
      figure: BORROWED_FIGURES[source],
      diatonic: false,
      what,
      next: { degree: next, what: nextWhy },
    };
  }

  return {
    figure: "",
    diatonic: false,
    what: "Aucun degré de cette tonalité ne le produit : c'est une couleur posée par-dessus.",
  };
}

/** Deux accords sont-ils le même son ? On compare les hauteurs, pas les noms. */
function same(a: ChordRef, b: ChordRef): boolean {
  return a.type.id === b.type.id && pitchClass(a.root) === pitchClass(b.root);
}

export interface DirectionOptions {
  /** Triades ou septièmes : une grille se lit dans une seule taille. */
  size?: ChordSize;
}

/**
 * Où aller depuis cet accord — et pourquoi.
 *
 * `from` vaut `null` au tout début : il n'y a alors pas de suite attestée à
 * citer, mais les degrés, eux, ont déjà leur rôle. La liste n'est donc jamais
 * vide, même sur une grille blanche.
 *
 * Un accord ne se présente qu'une fois : la première famille qui le réclame est
 * celle qui l'explique le mieux (voir l'ordre de `MOVES`). Et on ne propose
 * jamais de rester sur place.
 */
export function directionsFrom(
  tonic: Note,
  from: ChordRef | null,
  options: DirectionOptions = {},
): Direction[] {
  const size = options.size ?? 3;
  const chords = diatonicChords(tonic, size);
  const here = from ? placeIn(tonic, from) : null;

  const suite =
    here === null
      ? []
      : here.degree !== undefined
        ? attested(chords, here.degree)
        : here.next
          ? [fromDegree(chords, here.next.degree, "suite", here.next.what)]
          : [];

  const all = [
    ...suite,
    ...byRole(chords, "repos", "rentrer"),
    ...byRole(chords, "tension", "tendre"),
    ...byRole(chords, "depart", "eloigner"),
    ...secondaryDominants(tonic, size, chords),
    ...borrowings(tonic, size),
  ];

  const seen = new Set<string>();
  if (from) seen.add(fingerprint(from));

  return all.filter((direction) => {
    const id = fingerprint(direction);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Rangées par famille, dans l'ordre de `MOVES`, les familles vides en moins. */
export function byMove(
  directions: Direction[],
): { move: Move; directions: Direction[] }[] {
  return MOVES.map((move) => ({
    move,
    directions: directions.filter((direction) => direction.move === move.id),
  })).filter((group) => group.directions.length > 0);
}

function fingerprint(chord: ChordRef): string {
  return `${pitchClass(chord.root)}:${chord.type.id}`;
}
