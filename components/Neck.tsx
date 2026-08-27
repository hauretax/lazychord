import type { Instrument } from "@/lib/instruments.ts";
import { formatNote, pitch, pitchClass, type Note } from "@/lib/theory.ts";

/** Une octave entière : de la corde à vide à la douzième case. */
export const FRETS = 12;

const FRET_W = 30;
const ROW_H = 22;
/** À gauche du sillet : le nom de la corde, et ses notes à vide. */
const PAD_LEFT = 46;
const PAD_TOP = 6;
const PAD_BOTTOM = 16;

/** Les repères du manche, ceux qu'on a sous les yeux en jouant. */
const MARKERS = [3, 5, 7, 9];
const DOUBLE_MARKER = 12;

export interface NeckProps {
  instrument: Instrument;
  /** Les notes de la gamme, dans l'ordre, la tonique en tête. */
  scale: Note[];
  /** Le chiffrage de chaque degré : `1 2 ♭3 4 5 6 ♭7`. */
  degrees: string[];
  /** Ce qu'on écrit dans les pastilles. */
  labels: "degree" | "note";
  /** La note qui grince, s'il y en a une : son rang dans la gamme. */
  avoid?: number;
  caption: string;
}

/**
 * Le manche entier, à l'horizontale — comme on le voit en jouant.
 *
 * Un diagramme d'accord montre cinq cases ; une gamme se travaille sur toute
 * l'octave. Les cordes sont donc rangées comme sur l'instrument : la première
 * en haut, la dernière en bas.
 */
export function Neck({
  instrument,
  scale,
  degrees,
  labels,
  avoid,
  caption,
}: NeckProps) {
  const count = instrument.strings.length;
  const width = PAD_LEFT + FRETS * FRET_W + 10;
  const height = PAD_TOP + count * ROW_H + PAD_BOTTOM;

  /** Où trouver chaque hauteur dans la gamme, pour la nommer d'un coup. */
  const byPitch = new Map(
    scale.map((note, index) => [pitchClass(note), index]),
  );

  const nutX = PAD_LEFT;
  const fretX = (fret: number) => nutX + fret * FRET_W;
  /** Le doigt se pose entre deux barrettes ; la corde à vide, avant le sillet. */
  const dotX = (fret: number) => (fret === 0 ? nutX - 16 : fretX(fret - 0.5));
  // La corde la plus grave se dessine en bas : on inverse l'ordre du diagramme.
  const rowY = (string: number) =>
    PAD_TOP + (count - 1 - string + 0.5) * ROW_H;

  return (
    <figure className="neck">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={caption}>
        {/* Les repères, d'abord : ils passent sous les cordes. */}
        {MARKERS.map((fret) => (
          <circle
            key={fret}
            className="neck__marker"
            cx={fretX(fret - 0.5)}
            cy={PAD_TOP + (count * ROW_H) / 2}
            r={4}
          />
        ))}
        {[0.35, 0.65].map((share) => (
          <circle
            key={share}
            className="neck__marker"
            cx={fretX(DOUBLE_MARKER - 0.5)}
            cy={PAD_TOP + count * ROW_H * share}
            r={4}
          />
        ))}

        {Array.from({ length: FRETS }, (_, index) => (
          <line
            key={index}
            className="neck__fret"
            x1={fretX(index + 1)}
            y1={PAD_TOP}
            x2={fretX(index + 1)}
            y2={PAD_TOP + count * ROW_H}
          />
        ))}

        <line
          className="neck__nut"
          x1={nutX}
          y1={PAD_TOP}
          x2={nutX}
          y2={PAD_TOP + count * ROW_H}
        />

        {instrument.strings.map((string, index) => (
          <g key={index}>
            <line
              className="neck__string"
              x1={nutX}
              y1={rowY(index)}
              x2={fretX(FRETS)}
              y2={rowY(index)}
            />
            <text className="neck__open" x={nutX - 34} y={rowY(index)}>
              {formatNote(string.slice(0, -1))}
            </text>
          </g>
        ))}

        {instrument.strings.map((string, index) => {
          const open = pitch(string);

          return Array.from({ length: FRETS + 1 }, (_, fret) => {
            const degree = byPitch.get((open + fret) % 12);
            if (degree === undefined) return null;

            const isRoot = degree === 0;
            const text =
              labels === "degree"
                ? degrees[degree]
                : formatNote(scale[degree]);

            return (
              <g
                key={`${index}-${fret}`}
                className="neck__note"
                data-root={isRoot || undefined}
                data-avoid={degree === avoid || undefined}
              >
                <circle cx={dotX(fret)} cy={rowY(index)} r={8.5} />
                <text x={dotX(fret)} y={rowY(index)}>
                  {text}
                </text>
              </g>
            );
          });
        })}

        {Array.from({ length: FRETS + 1 }, (_, fret) => (
          <text
            key={fret}
            className="neck__number"
            x={dotX(fret)}
            y={PAD_TOP + count * ROW_H + 11}
          >
            {fret}
          </text>
        ))}
      </svg>
      <figcaption className="neck__caption">{caption}</figcaption>
    </figure>
  );
}
