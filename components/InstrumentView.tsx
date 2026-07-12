"use client";

import { useState } from "react";

import { Fretboard } from "@/components/Fretboard.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { shapesFor } from "@/lib/shapes.ts";
import {
  CHORD_TYPES,
  diatonicChords,
  formatNote,
  frenchName,
  type ChordType,
  type Note,
} from "@/lib/theory.ts";

/** Les douze fondamentales, dans l'orthographe qu'on lit sur une grille. */
const ROOTS: Note[] = [
  "C", "Db", "D", "Eb", "E", "F",
  "F#", "G", "Ab", "A", "Bb", "B",
];

export interface InstrumentViewProps {
  instrument: Instrument;
  /** La tonalité choisie sur le cercle : ses accords passent en tête. */
  tonic: Note;
}

export function InstrumentView({ instrument, tonic }: InstrumentViewProps) {
  const [typeId, setTypeId] = useState("major");
  const type = CHORD_TYPES.find((candidate) => candidate.id === typeId)!;
  const chords = diatonicChords(tonic);

  return (
    <div className="instrument">
      <section>
        <header className="instrument__header">
          <h2 className="instrument__title">
            Les accords de {formatNote(tonic)} majeur
          </h2>
          <p className="instrument__hint">
            Les sept accords de la tonalité choisie sur le cercle.
          </p>
        </header>
        <div className="grid">
          {chords.map((chord) => (
            <ChordCard
              key={chord.roman}
              instrument={instrument}
              root={chord.root}
              type={chord.type}
              name={chord.symbol}
              degree={chord.roman}
            />
          ))}
        </div>
      </section>

      <section>
        <header className="instrument__header">
          <h2 className="instrument__title">Tous les accords</h2>
        </header>

        <div className="chips" role="tablist" aria-label="Type d'accord">
          {CHORD_TYPES.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              role="tab"
              className="chip"
              aria-selected={candidate.id === typeId}
              onClick={() => setTypeId(candidate.id)}
            >
              {candidate.label}
            </button>
          ))}
        </div>

        <div className="grid">
          {ROOTS.map((root) => (
            <ChordCard
              key={root}
              instrument={instrument}
              root={root}
              type={type}
              name={formatNote(root) + type.suffix}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

interface ChordCardProps {
  instrument: Instrument;
  root: Note;
  type: ChordType;
  name: string;
  degree?: string;
}

function ChordCard({ instrument, root, type, name, degree }: ChordCardProps) {
  const shapes = shapesFor(instrument, root, type);
  const [position, setPosition] = useState(0);

  if (shapes.length === 0) {
    return (
      <article className="card">
        <h3 className="card__name">{name}</h3>
        <p className="card__empty">Pas de doigté connu</p>
      </article>
    );
  }

  // Une fondamentale ou un type qui change peut faire disparaître la position
  // qu'on regardait : on retombe sur la première plutôt que sur du vide.
  const index = Math.min(position, shapes.length - 1);

  return (
    <article className="card">
      <h3 className="card__name">
        {name}
        {degree && <span className="card__degree">{degree}</span>}
      </h3>

      <Fretboard
        instrument={instrument}
        shape={shapes[index]}
        label={`${frenchName(root)} ${type.label.toLowerCase()}, position ${index + 1}`}
      />

      {shapes.length > 1 && (
        <div className="card__positions">
          {shapes.map((_, candidate) => (
            <button
              key={candidate}
              type="button"
              className="card__position"
              aria-label={`Position ${candidate + 1} de ${name}`}
              aria-pressed={candidate === index}
              onClick={() => setPosition(candidate)}
            />
          ))}
        </div>
      )}
    </article>
  );
}
