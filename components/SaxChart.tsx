import {
  KEY_ORDER,
  SAX_KEYS,
  arpeggio,
  describeFingering,
  describeKeys,
  saxophoneFor,
  type SaxFingering,
  type SaxKey,
} from "@/lib/saxophone.ts";
import { formatNote, frenchName, type Note } from "@/lib/theory.ts";

/**
 * Le schéma des clés, vu comme le saxophone est posé devant soi : le bec en
 * haut, le pavillon en bas.
 *
 * Les six trous principaux sont des cercles, alignés sur le tube en deux
 * colonnes de trois — la main gauche puis la main droite. Tout le reste est une
 * clé, donc une pastille allongée : les palmes et la clé d'octave à gauche du
 * tube, les tables des petits doigts sous chaque main, les clés de côté à
 * droite. Un saxophoniste doit reconnaître son instrument avant de lire quoi
 * que ce soit.
 */
type Shape =
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number; rx?: number };

const SHAPES: Record<SaxKey, Shape> = {
  octave: { kind: "rect", x: 4, y: 36, w: 11, h: 6.5, rx: 3.2 },
  palmEb: { kind: "rect", x: 5, y: 10, w: 10, h: 4.5 },
  palmD: { kind: "rect", x: 5, y: 17, w: 10, h: 4.5 },
  palmF: { kind: "rect", x: 5, y: 24, w: 10, h: 4.5 },
  frontF: { kind: "circle", cx: 30, cy: 16, r: 3 },
  left1: { kind: "circle", cx: 30, cy: 28, r: 6 },
  bis: { kind: "circle", cx: 37.5, cy: 36, r: 2.8 },
  left2: { kind: "circle", cx: 30, cy: 44, r: 6 },
  left3: { kind: "circle", cx: 30, cy: 60, r: 6 },
  // La table du petit doigt gauche : le sol♯ au-dessus, le do♯ en colonne à
  // l'extérieur, le si et le si♭ empilés à côté. C'est le seul endroit de
  // l'instrument où quatre clés se touchent.
  tableGsharp: { kind: "rect", x: 4, y: 70, w: 12, h: 4.5 },
  tableCsharp: { kind: "rect", x: 4, y: 77, w: 5.5, h: 10 },
  tableB: { kind: "rect", x: 10.5, y: 77, w: 5.5, h: 4.5 },
  tableBb: { kind: "rect", x: 10.5, y: 82.5, w: 5.5, h: 4.5 },
  sideE: { kind: "rect", x: 43, y: 64, w: 11, h: 4.5 },
  sideC: { kind: "rect", x: 43, y: 71, w: 11, h: 4.5 },
  sideBb: { kind: "rect", x: 43, y: 78, w: 11, h: 4.5 },
  right1: { kind: "circle", cx: 30, cy: 92, r: 6 },
  highFsharp: { kind: "rect", x: 43, y: 88, w: 9, h: 4.5 },
  right2: { kind: "circle", cx: 30, cy: 108, r: 6 },
  sideFsharp: { kind: "rect", x: 43, y: 113, w: 9, h: 4.5 },
  right3: { kind: "circle", cx: 30, cy: 124, r: 6 },
  tableC: { kind: "rect", x: 6, y: 132, w: 11, h: 4.5 },
  tableEb: { kind: "rect", x: 6, y: 139, w: 11, h: 4.5 },
};

/** Retire l'octave d'une note : « D#5 » → « D# ». */
function bare(note: Note): Note {
  return note.replace(/-?\d+$/, "");
}

export interface SaxKeysProps {
  fingering: SaxFingering;
  /**
   * Ce que le schéma annonce à un lecteur d'écran. Par défaut, la note écrite
   * et les clés ; l'arpège y ajoute la note réelle, qu'il est seul à connaître.
   */
  label?: string;
}

/**
 * Un doigté, dessiné.
 *
 * Même grammaire visuelle que la pastille de doigt sur un manche : la clé
 * enfoncée se remplit, les autres restent en creux. Toutes sont dessinées, y
 * compris celles qu'on ne touche pas — un schéma amputé de ses clés inertes ne
 * serait plus un saxophone.
 */
export function SaxKeys({ fingering, label }: SaxKeysProps) {
  const pressed = new Set(fingering.keys);
  const spoken =
    label ??
    `${frenchName(bare(fingering.written))} écrit : ${describeKeys(fingering.keys)}`;

  return (
    <svg
      className="sax__keys"
      viewBox="0 0 58 148"
      role="img"
      aria-label={spoken}
    >
      <rect className="sax__body" x={22} y={6} width={16} height={128} rx={8} />

      {KEY_ORDER.map((key) => {
        const shape = SHAPES[key];
        const on = pressed.has(key) || undefined;
        const group = SAX_KEYS[key].group;

        return shape.kind === "circle" ? (
          <circle
            key={key}
            className="sax__key"
            data-group={group}
            data-on={on}
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
          />
        ) : (
          <rect
            key={key}
            className="sax__key"
            data-group={group}
            data-on={on}
            x={shape.x}
            y={shape.y}
            width={shape.w}
            height={shape.h}
            rx={shape.rx ?? 2.2}
          />
        );
      })}
    </svg>
  );
}

export interface SaxChartProps {
  /** Les notes à jouer, en **son réel**, dans l'ordre. Un accord s'arpège. */
  notes: Note[];
  /** La transposition de l'instrument, en demi-tons (l'alto : 9). */
  transpose: number;
  /** L'octave de départ, quand une note tombe à plusieurs endroits. Optionnel. */
  from?: Note;
}

/**
 * Un accord au saxophone : son arpège, doigté par doigté.
 *
 * Chaque note porte ses **deux** hauteurs, distinctement libellées. C'est tout
 * l'enjeu pour un instrument transpositeur : une app qui confond la note lue et
 * la note entendue est pire qu'inutile à un vent. Ici, « écrit » est ce qu'on
 * pose sur le pupitre, « réel » ce que la salle entend.
 */
export function SaxChart({ notes, transpose, from }: SaxChartProps) {
  const steps = arpeggio(notes, transpose, from);
  const sax = saxophoneFor(transpose);

  const preamble =
    transpose === 0
      ? "Saxophone en ut : ce qui est écrit sonne tel quel."
      : sax
        ? `Saxophone ${sax.name.toLowerCase()} en ${sax.key} : ce qui est écrit sonne ${sax.sounds}.`
        : `Instrument transpositeur : ce qui est écrit sonne ${transpose} demi-tons plus bas.`;

  return (
    <div className="sax">
      <p className="sax__transposition">{preamble}</p>

      <ol className="sax__arpeggio">
        {steps.map((step, index) => {
          const [main, ...others] = step.fingerings;

          if (!main || !step.written || !step.concert) {
            return (
              <li
                key={`${step.note}-${index}`}
                className="sax__step"
                data-out="true"
              >
                <p className="sax__names">
                  <span className="sax__name">
                    <span className="sax__tag">réel</span>
                    <span className="sax__note sax__note--concert">
                      {formatNote(step.note)}
                    </span>
                  </span>
                </p>
                <p className="sax__out">
                  hors de la tessiture
                  {sax ? ` du saxophone ${sax.name.toLowerCase()}` : ""}
                </p>
              </li>
            );
          }

          return (
            <li key={`${step.note}-${index}`} className="sax__step">
              <p className="sax__names">
                <span className="sax__name">
                  <span className="sax__tag">écrit</span>
                  <span className="sax__note">{formatNote(step.written)}</span>
                </span>
                <span className="sax__name">
                  <span className="sax__tag">réel</span>
                  <span className="sax__note sax__note--concert">
                    {formatNote(step.concert)}
                  </span>
                </span>
              </p>

              <SaxKeys
                fingering={main}
                label={describeFingering(main, transpose)}
              />

              {main.what && <p className="sax__what">{main.what}</p>}

              {others.length > 0 && (
                <details className="sax__more">
                  <summary className="sax__summary">
                    {others.length === 1
                      ? "+ 1 doigté"
                      : `+ ${others.length} doigtés`}
                  </summary>
                  <ul className="sax__alts">
                    {others.map((other) => (
                      <li key={other.keys.join("+")} className="sax__alt">
                        <SaxKeys
                          fingering={other}
                          label={describeFingering(other, transpose)}
                        />
                        <p className="sax__alt-name">{other.name}</p>
                        {other.what && (
                          <p className="sax__what">{other.what}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
