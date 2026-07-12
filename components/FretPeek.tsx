"use client";

import { Fretboard } from "@/components/Fretboard.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { noteOnFretboard, shapesFor } from "@/lib/shapes.ts";
import {
  chordNotes,
  formatNote,
  frenchName,
  type ChordType,
  type Note,
} from "@/lib/theory.ts";

/** Ce sur quoi on vient de taper : une note de la gamme, ou un accord. */
export type Picked =
  | { kind: "note"; note: Note }
  | { kind: "chord"; root: Note; type: ChordType; name: string; degree?: string };

export interface FretPeekProps {
  instrument: Instrument;
  picked: Picked;
  onClose: () => void;
}

/**
 * Le petit encadré qui montre, sur l'instrument choisi, ce qu'on vient de
 * toucher : les doigtés d'un accord, ou l'endroit où tombe une note.
 */
export function FretPeek({ instrument, picked, onClose }: FretPeekProps) {
  const boards =
    picked.kind === "chord"
      ? shapesFor(instrument, picked.root, picked.type)
      : [noteOnFretboard(instrument, picked.note)];

  const title =
    picked.kind === "chord" ? picked.name : formatNote(picked.note);

  const detail =
    picked.kind === "chord"
      ? chordNotes(picked.root, picked.type).map(formatNote).join(" ")
      : "Toutes ses positions dans les cinq premières cases.";

  return (
    <aside className="peek" aria-live="polite">
      <header className="peek__head">
        <h4 className="peek__name">{title}</h4>
        {picked.kind === "chord" && picked.degree && (
          <span className="peek__degree">{picked.degree}</span>
        )}
        <span className="peek__instrument">
          {instrument.name} · {instrument.detail}
        </span>
        <button
          type="button"
          className="peek__close"
          onClick={onClose}
          aria-label="Fermer l’aperçu"
        >
          ✕
        </button>
      </header>

      {boards.length > 0 ? (
        <div className="peek__boards">
          {boards.map((shape, index) => (
            <figure key={index} className="peek__board">
              <Fretboard
                instrument={instrument}
                shape={shape}
                variant={picked.kind === "note" ? "note" : "chord"}
                label={
                  picked.kind === "chord"
                    ? `${frenchName(picked.root)} ${picked.type.label.toLowerCase()}, position ${index + 1}`
                    : `${frenchName(picked.note)} sur le manche`
                }
              />
              {boards.length > 1 && (
                <figcaption className="peek__position">
                  Position {index + 1}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      ) : (
        <p className="peek__empty">Pas de doigté connu pour cet accord.</p>
      )}

      <p className="peek__detail">{detail}</p>
    </aside>
  );
}
