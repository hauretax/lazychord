import { pitchClass, type Note } from "@/lib/theory.ts";

/** Deux octaves : de quoi loger même une treizième, qui monte à la sixte au-dessus. */
const OCTAVES = 2;

/** Les touches blanches d'une octave, en demi-tons depuis le do. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];

/** Les noires, avec la blanche à cheval sur laquelle elles se posent. */
const BLACK = [
  { semitone: 1, after: 0 },
  { semitone: 3, after: 1 },
  { semitone: 6, after: 3 },
  { semitone: 8, after: 4 },
  { semitone: 10, after: 5 },
];

const KEY_WIDTH = 14;
const KEY_HEIGHT = 62;
const BLACK_WIDTH = 9;
const BLACK_HEIGHT = 38;

export interface KeyboardProps {
  /** Les notes à allumer : celles de l'accord, ou une seule. */
  notes: Note[];
  /** La fondamentale, qu'on distingue des autres. */
  root?: Note;
  label: string;
}

/**
 * Un clavier, avec les notes de l'accord allumées.
 *
 * Rien n'est consulté nulle part : un accord au piano, ce sont ses notes, et
 * elles se déduisent entièrement de la théorie. C'est pourquoi le clavier sait
 * dessiner les trente-neuf types d'accords sans qu'on ait eu à trouver la
 * moindre grille de doigtés.
 */
export function Keyboard({ notes, root, label }: KeyboardProps) {
  const lit = new Set(notes.map(pitchClass));
  const rootPitch = root === undefined ? undefined : pitchClass(root);

  const whiteCount = WHITE.length * OCTAVES;
  const width = whiteCount * KEY_WIDTH;

  /** La position d'une blanche, comptée en touches blanches depuis la gauche. */
  const whiteX = (octave: number, index: number) =>
    (octave * WHITE.length + index) * KEY_WIDTH;

  return (
    <svg
      className="keyboard"
      viewBox={`0 0 ${width} ${KEY_HEIGHT}`}
      role="img"
      aria-label={label}
    >
      {Array.from({ length: OCTAVES }, (_, octave) =>
        WHITE.map((semitone, index) => (
          <rect
            key={`w${octave}-${index}`}
            className="keyboard__white"
            data-lit={lit.has(semitone) || undefined}
            data-root={semitone === rootPitch || undefined}
            x={whiteX(octave, index)}
            y={0}
            width={KEY_WIDTH}
            height={KEY_HEIGHT}
            rx={1.5}
          />
        )),
      )}

      {/* Les noires se posent par-dessus, à cheval sur deux blanches. */}
      {Array.from({ length: OCTAVES }, (_, octave) =>
        BLACK.map(({ semitone, after }) => (
          <rect
            key={`b${octave}-${semitone}`}
            className="keyboard__black"
            data-lit={lit.has(semitone) || undefined}
            data-root={semitone === rootPitch || undefined}
            x={whiteX(octave, after) + KEY_WIDTH - BLACK_WIDTH / 2}
            y={0}
            width={BLACK_WIDTH}
            height={BLACK_HEIGHT}
            rx={1.5}
          />
        )),
      )}
    </svg>
  );
}
