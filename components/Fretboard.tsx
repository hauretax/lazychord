import { FRET_COUNT, MUTED, type Shape } from "@/lib/shapes.ts";
import type { Instrument } from "@/lib/instruments.ts";

const PAD_X = 13;
const PAD_TOP = 20;
const PAD_BOTTOM = 5;
const STRING_GAP = 17;
const FRET_GAP = 18;

export interface FretboardProps {
  instrument: Instrument;
  shape: Shape;
  /**
   * Ce que le dessin représente. Pour un accord, une corde sans doigt est une
   * corde qu'on étouffe : on la barre d'une croix. Pour une note seule, c'est
   * juste qu'elle ne se trouve pas sur cette corde — on ne dessine rien, sans
   * quoi on lirait « n'y touche pas » là où il n'y a rien à dire.
   */
  variant?: "chord" | "note";
  /** Décrit le dessin pour les lecteurs d'écran. */
  label: string;
}

/**
 * Un diagramme de manche : les cordes à la verticale, les cases à
 * l'horizontale, vues comme quand on tient l'instrument devant soi.
 */
export function Fretboard({
  instrument,
  shape,
  variant = "chord",
  label,
}: FretboardProps) {
  const count = instrument.strings.length;
  const width = PAD_X * 2 + (count - 1) * STRING_GAP;
  const height = PAD_TOP + FRET_COUNT * FRET_GAP + PAD_BOTTOM;

  const stringX = (index: number) => PAD_X + index * STRING_GAP;
  const fretY = (row: number) => PAD_TOP + row * FRET_GAP;
  /** Le doigt se pose entre deux barrettes, pas dessus. */
  const dotY = (fret: number) => fretY(fret - shape.baseFret + 0.5);

  const atNut = shape.baseFret === 1;

  return (
    <svg
      className="fretboard"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      {/* Le sillet, épais, sert de repère : sans lui, on ne sait pas où l'on est
          sur le manche — d'où le numéro de case affiché à sa place. */}
      <line
        className={atNut ? "fretboard__nut" : "fretboard__fret"}
        x1={stringX(0)}
        y1={fretY(0)}
        x2={stringX(count - 1)}
        y2={fretY(0)}
      />
      {!atNut && (
        <text className="fretboard__basefret" x={2} y={dotY(shape.baseFret)}>
          {shape.baseFret}
        </text>
      )}

      {Array.from({ length: FRET_COUNT }, (_, row) => (
        <line
          key={row}
          className="fretboard__fret"
          x1={stringX(0)}
          y1={fretY(row + 1)}
          x2={stringX(count - 1)}
          y2={fretY(row + 1)}
        />
      ))}

      {instrument.strings.map((_, index) => (
        <line
          key={index}
          className="fretboard__string"
          x1={stringX(index)}
          y1={fretY(0)}
          x2={stringX(index)}
          y2={fretY(FRET_COUNT)}
        />
      ))}

      {shape.barre && (
        <rect
          className="fretboard__barre"
          x={stringX(shape.barre.from) - 5}
          y={dotY(shape.barre.fret) - 5.5}
          width={stringX(shape.barre.to) - stringX(shape.barre.from) + 10}
          height={11}
          rx={5.5}
        />
      )}

      {shape.frets.map((fret, index) => {
        const x = stringX(index);

        // Au-dessus du sillet : un rond pour une corde à vide, une croix pour
        // une corde qu'on étouffe.
        if (fret === MUTED) {
          if (variant === "note") return null;
          return (
            <g key={index} className="fretboard__muted">
              <line x1={x - 3.5} y1={7} x2={x + 3.5} y2={14} />
              <line x1={x - 3.5} y1={14} x2={x + 3.5} y2={7} />
            </g>
          );
        }
        if (fret === 0) {
          return (
            <circle
              key={index}
              className="fretboard__open"
              cx={x}
              cy={10.5}
              r={3.5}
            />
          );
        }
        return (
          <circle
            key={index}
            className="fretboard__dot"
            cx={x}
            cy={dotY(fret)}
            r={5.5}
          />
        );
      })}
    </svg>
  );
}
