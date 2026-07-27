"use client";

import { useState } from "react";

import { ChordDiagram } from "@/components/ChordDiagram.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { saxophoneFor } from "@/lib/saxophone.ts";
import { shapesFor } from "@/lib/shapes.ts";
import {
  CHORD_TYPES,
  FAMILY_LABELS,
  chordTypeById,
  diatonicChords,
  formatNote,
  frenchName,
  type ChordFamily,
  type ChordType,
  type Note,
} from "@/lib/theory.ts";

/** Les douze fondamentales, dans l'orthographe qu'on lit sur une grille. */
const ROOTS: Note[] = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

const FAMILIES = Object.keys(FAMILY_LABELS) as ChordFamily[];

export interface InstrumentViewProps {
  instrument: Instrument;
  /** La tonalité choisie sur le cercle : ses accords passent en tête. */
  tonic: Note;
}

export function InstrumentView({ instrument, tonic }: InstrumentViewProps) {
  const [typeId, setTypeId] = useState("major");
  const type = chordTypeById(typeId);
  const chords = diatonicChords(tonic);
  const sax =
    instrument.kind === "wind"
      ? saxophoneFor(instrument.transpose ?? 0)
      : undefined;

  return (
    <div className="instrument">
      <section>
        <header className="instrument__header">
          <h2 className="instrument__title">
            Les accords de {formatNote(tonic)} majeur
          </h2>
          <p className="instrument__hint">
            Les sept accords de la tonalité choisie sur le cercle.
            {/* Dite une fois pour toute la page, et non sur chacune des sept
                cartes : répétée, la phrase la plus importante devient du bruit
                et repousse les doigtés hors de l'écran. */}
            {sax &&
              ` ${sax.name} en ${sax.key} : ce qui est écrit sonne ${sax.sounds}, et un accord s’y joue en arpège.`}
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
          <p className="instrument__hint">
            Trente-neuf types, sur les douze fondamentales.
          </p>
        </header>

        {/* Trente-neuf types en vrac seraient illisibles : on les range. */}
        {FAMILIES.map((family) => (
          <div key={family} className="chips__group">
            <h3 className="chips__label">{FAMILY_LABELS[family]}</h3>
            <div
              className="chips"
              role="group"
              aria-label={FAMILY_LABELS[family]}
            >
              {CHORD_TYPES.filter(
                (candidate) => candidate.family === family,
              ).map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  className="chip"
                  aria-pressed={candidate.id === typeId}
                  onClick={() => setTypeId(candidate.id)}
                >
                  {candidate.label}
                </button>
              ))}
            </div>
          </div>
        ))}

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

  const keyboard = instrument.kind === "keyboard";
  const wind = instrument.kind === "wind";
  // Ni le clavier ni le vent ne consultent de grille : leurs accords se
  // déduisent des notes. « Pas de doigté connu » ne les concerne donc jamais.
  const gridless = keyboard || wind;

  if (!gridless && shapes.length === 0) {
    return (
      <article className="card">
        <h3 className="card__name">{name}</h3>
        <p className="card__empty">Pas de doigté connu</p>
      </article>
    );
  }

  // Une fondamentale ou un type qui change peut faire disparaître la position
  // qu'on regardait : on retombe sur la première plutôt que sur du vide.
  const index = Math.min(position, Math.max(shapes.length - 1, 0));

  return (
    <article
      className="card"
      data-keyboard={keyboard || undefined}
      data-wind={wind || undefined}
    >
      <h3 className="card__name">
        {name}
        {degree && <span className="card__degree">{degree}</span>}
      </h3>

      <ChordDiagram
        instrument={instrument}
        root={root}
        type={type}
        shape={gridless ? undefined : shapes[index]}
        label={`${frenchName(root)} ${type.label.toLowerCase()}${gridless ? "" : `, position ${index + 1}`}`}
      />

      {!gridless && shapes.length > 1 && (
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
