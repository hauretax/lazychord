"use client";

import {
  MELODY_ROWS,
  OCTAVES,
  intoBars,
  rowFigure,
  rowLabel,
  rowNote,
  rowPitch,
  stepAt,
  totalBeats,
  type Composition,
  type Lane,
} from "@/lib/composition.ts";
import { INSTRUMENTS } from "@/lib/instruments.ts";
import {
  chordPitchClasses,
  chordTypeById,
  formatNote,
  type Note,
} from "@/lib/theory.ts";

export interface CreateMelodyProps {
  composition: Composition;
  lane: Lane;
  /** L'altération que pose le crayon : -1, 0 ou +1. */
  pencil: number;
  /** La case qui sonne, en subdivisions, ou `null` à l'arrêt. */
  playingCell: number | null;
  onLane: (lane: Lane) => void;
  onRemove: () => void;
  onPlace: (at: number, row: number) => void;
}

/**
 * Une ligne de mélodie, écrite pas à pas.
 *
 * Les colonnes sont les temps — les mêmes que ceux de la grille d'accords, à la
 * case près — et les lignes sont **les degrés de la gamme**, pas les douze
 * demi-tons. C'est la thèse de l'app : on compose *dans* une tonalité, et une
 * grille chromatique obligerait à savoir d'avance quelles touches sont dedans.
 *
 * Deux choses qu'on ne trouve nulle part ailleurs, et que l'app peut donner
 * gratuitement :
 *
 * - **la couleur harmonique** — sur chaque temps, l'app sait quel accord sonne.
 *   Les cases qui tombent sur une note de cet accord sont éclaircies : une note
 *   d'accord se **pose**, une note étrangère se **traverse**. C'est exactement ce
 *   que personne n'a en tête en écrivant une mélodie ;
 * - **l'altération ponctuelle** — le crayon ♭ / ♮ / ♯ permet de sortir de la
 *   gamme. Sans elle, les emprunts et les dominantes secondaires proposés côté
 *   accords n'auraient aucun écho dans la mélodie, et la ligne sonnerait à côté
 *   de sa propre grille.
 */
export function CreateMelody({
  composition,
  lane,
  pencil,
  playingCell,
  onLane,
  onRemove,
  onPlace,
}: CreateMelodyProps) {
  const { key, division } = composition;
  const total = totalBeats(composition.steps);
  const cells = total * division;

  const opens = new Set(
    intoBars(composition.steps, composition.bar).map((bar) => bar.beat),
  );

  // Les notes de l'accord qui sonne, temps par temps. On les calcule une fois :
  // huit lignes fois cent cases les redemanderaient huit cents fois.
  const tones = Array.from({ length: total }, (_, beat) => {
    const found = stepAt(composition.steps, beat);
    if (!found) return null;
    try {
      return new Set(
        chordPitchClasses(found.step.root, chordTypeById(found.step.typeId)),
      );
    } catch {
      return null;
    }
  });

  const rows = Array.from(
    { length: MELODY_ROWS },
    (_, row) => rowPitch(key, row) % 12,
  );
  const written = new Map(lane.notes.map((note) => [note.at, note]));

  return (
    <section className="create__lane" aria-label={`Ligne ${lane.name}`}>
      <header className="create__laneheader">
        <input
          type="text"
          className="create__lanename"
          value={lane.name}
          aria-label="Nom de la ligne"
          autoComplete="off"
          onChange={(event) => onLane({ ...lane, name: event.target.value })}
        />

        {/* L'instrument de la ligne : c'est lui qui fait un arrangement plutôt
            qu'une mélodie. « Suivre » garde le comportement d'avant, où la
            ligne sonne comme l'instrument qu'on regarde. */}
        <label className="create__lanefield">
          <span className="sr-only">Instrument de la ligne {lane.name}</span>
          <select
            className="create__select"
            value={lane.instrumentId ?? ""}
            onChange={(event) =>
              onLane({
                ...lane,
                instrumentId: event.target.value || undefined,
              })
            }
          >
            {/* Chaque libellé se préfixe de « Son : ». Replié, un menu
                n'affiche que l'option choisie — et « Suivre » posé à côté de
                « Grave » ne disait à personne qu'il s'agissait de
                l'instrument. Le préfixe rend la commande lisible sans
                réclamer une étiquette de plus dans une barre déjà pleine. */}
            <option value="">Son : comme l’app</option>
            {INSTRUMENTS.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                Son :{" "}
                {candidate.family === candidate.variant
                  ? candidate.family
                  : `${candidate.family} ${candidate.variant}`}
              </option>
            ))}
          </select>
        </label>

        <label className="create__lanefield">
          <span className="sr-only">Registre de la ligne</span>
          <select
            className="create__select"
            value={lane.octave}
            onChange={(event) =>
              onLane({ ...lane, octave: Number(event.target.value) })
            }
          >
            {OCTAVES.map((octave) => (
              <option key={octave} value={octave}>
                {OCTAVE_LABELS[octave]}
              </option>
            ))}
          </select>
        </label>

        <label className="create__lanefield">
          <span className="sr-only">Volume de la ligne {lane.name}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={lane.gain}
            aria-label={`Volume de la ligne ${lane.name}`}
            onChange={(event) =>
              onLane({ ...lane, gain: Number(event.target.value) })
            }
          />
        </label>

        <button
          type="button"
          className="create__toggle"
          aria-pressed={lane.muted}
          aria-label={`Couper la ligne ${lane.name}`}
          onClick={() => onLane({ ...lane, muted: !lane.muted })}
        >
          Muet
        </button>

        <button
          type="button"
          className="create__remove"
          aria-label={`Supprimer la ligne ${lane.name}`}
          onClick={onRemove}
        >
          Supprimer
        </button>
      </header>

      <div className="create__lanerows" data-muted={lane.muted || undefined}>
        {/* De haut en bas : l'aigu au-dessus, comme sur une portée. */}
        {Array.from({ length: MELODY_ROWS }, (_, index) => {
          const row = MELODY_ROWS - 1 - index;
          return (
            <div key={row} className="create__band create__band--melody">
              <span className="create__rowlabel create__rowlabel--degree">
                {rowLabel(key, row)}
              </span>
              {Array.from({ length: cells }, (_, at) => {
                const beat = Math.floor(at / division);
                const note = written.get(at);
                const on = note?.row === row;
                return (
                  <button
                    key={at}
                    type="button"
                    className="create__cell"
                    data-on={on || undefined}
                    data-shift={
                      on && note!.shift !== 0 ? note!.shift : undefined
                    }
                    data-chord={tones[beat]?.has(rows[row]) || undefined}
                    data-beat={at % division === 0 || undefined}
                    data-bar={
                      (at % division === 0 && opens.has(beat)) || undefined
                    }
                    data-now={playingCell === at || undefined}
                    aria-pressed={on}
                    aria-label={cellLabel(
                      key,
                      row,
                      beat,
                      at % division,
                      division,
                    )}
                    onClick={() => onPlace(at, row)}
                  >
                    {on && note!.shift !== 0
                      ? note!.shift > 0
                        ? "♯"
                        : "♭"
                      : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      <p className="create__lanehint">
        Crayon <strong>{pencil === 0 ? "♮" : pencil > 0 ? "♯" : "♭"}</strong> —
        les cases claires sont les notes de l’accord qui sonne : elles se
        posent, les autres se traversent.
      </p>
    </section>
  );
}

const OCTAVE_LABELS: Record<number, string> = {
  [-1]: "Grave",
  0: "Médium",
  1: "Aigu",
};

/** Un lecteur d'écran doit savoir *où* il est : quel degré, quel temps. */
function cellLabel(
  key: Note,
  row: number,
  beat: number,
  offset: number,
  division: number,
): string {
  const place =
    division === 1 || offset === 0
      ? `temps ${beat + 1}`
      : `temps ${beat + 1}, case ${offset + 1}`;
  return `${rowFigure(row)}, ${formatNote(rowNote(key, row))}, ${place}`;
}
