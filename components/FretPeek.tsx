"use client";

import { Fretboard } from "@/components/Fretboard.tsx";
import { Keyboard } from "@/components/Keyboard.tsx";
import { SaxChart } from "@/components/SaxChart.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { noteOnFretboard, shapesFor } from "@/lib/shapes.ts";
import {
  chordDegrees,
  chordNotes,
  formatNote,
  frenchName,
  type ChordType,
  type Note,
} from "@/lib/theory.ts";

/** Ce sur quoi on vient de taper : une note de la gamme, ou un accord. */
export type Picked =
  | { kind: "note"; note: Note }
  | {
      kind: "chord";
      root: Note;
      type: ChordType;
      name: string;
      degree?: string;
    };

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
  const keyboard = instrument.kind === "keyboard";
  const wind = instrument.kind === "wind";

  const boards =
    keyboard || wind
      ? []
      : picked.kind === "chord"
        ? shapesFor(instrument, picked.root, picked.type)
        : [noteOnFretboard(instrument, picked.note)];

  const title = picked.kind === "chord" ? picked.name : formatNote(picked.note);

  // Le rôle de chaque note : c'est la quinte diminuée qui fait le diminué, et la
  // septième mineure qui fait la dominante. Deux accords peuvent partager leurs
  // premières notes et n'avoir rien à voir.
  const roles =
    picked.kind === "chord" ? chordDegrees(picked.root, picked.type) : null;

  return (
    <aside className="peek" aria-live="polite">
      <header className="peek__head">
        <h4 className="peek__name">{title}</h4>
        {picked.kind === "chord" && picked.degree && (
          <span className="peek__degree">{picked.degree}</span>
        )}
        <span className="peek__instrument">
          {instrument.family} · {instrument.variant}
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

      <div
        className="peek__boards"
        data-keyboard={keyboard || undefined}
        data-wind={wind || undefined}
      >
        {keyboard ? (
          <Keyboard
            notes={
              picked.kind === "chord"
                ? chordNotes(picked.root, picked.type)
                : [picked.note]
            }
            root={picked.kind === "chord" ? picked.root : picked.note}
            label={title}
          />
        ) : wind ? (
          <SaxChart
            notes={
              picked.kind === "chord"
                ? chordNotes(picked.root, picked.type)
                : [picked.note]
            }
            transpose={instrument.transpose ?? 0}
          />
        ) : boards.length > 0 ? (
          boards.map((shape, index) => (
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
          ))
        ) : (
          <p className="peek__empty">
            Pas de doigté connu : tous ceux de la base faisaient sonner une note
            étrangère.
          </p>
        )}
      </div>

      {roles ? (
        <ol className="roles">
          {roles.map((degree) => (
            <li
              key={degree.figure}
              className="role"
              data-root={degree.figure === "1" || undefined}
              title={degree.role}
            >
              <span className="role__note">{formatNote(degree.note)}</span>
              <span className="role__figure">{degree.figure}</span>
              <span className="role__name">{degree.role}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="peek__detail">
          {keyboard
            ? "Sa touche, sur chaque octave."
            : wind
              ? "Son doigté — écrit d’un côté, entendu de l’autre."
              : "Toutes ses positions dans les cinq premières cases."}
        </p>
      )}
    </aside>
  );
}
