"use client";

import { useState } from "react";

import { ChordDiagram } from "@/components/ChordDiagram.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { saxophoneFor } from "@/lib/saxophone.ts";
import { shapesFor, shapesFrom } from "@/lib/shapes.ts";
import { HAND_POSITIONS } from "@/lib/tablature.ts";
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
  /**
   * La case à partir de laquelle on veut voir les accords.
   *
   * Le même accord se joue en bas et en haut du manche, et ce n'est pas le même
   * accord à l'oreille : plus haut, c'est plus serré, plus clair, ça se pose sur
   * une voix sans lui marcher dessus. L'app montrait toujours le bas — pas par
   * choix, par défaut. Ici on demande, et le doigté qui répond passe en tête.
   */
  const [hand, setHand] = useState(0);
  const type = chordTypeById(typeId);
  const chords = diatonicChords(tonic);
  const fretted = instrument.kind === "fretted";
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

          {/* Ça n'a de sens que sur un manche : un piano n'a pas de case, et un
              vent joue la note qu'il joue, où qu'il en soit de sa tessiture. */}
          {fretted && (
            <label className="instrument__from">
              <span className="instrument__fromlabel">Depuis la case</span>
              <select
                className="instrument__select"
                value={hand}
                onChange={(event) => setHand(Number(event.target.value))}
              >
                {HAND_POSITIONS.map((fret) => (
                  <option key={fret} value={fret}>
                    {fret === 0 ? "le sillet" : `${fret}e`}
                  </option>
                ))}
              </select>
              <span className="instrument__fromwhat">
                {hand === 0
                  ? "les doigtés d’usage, du plus courant au moins évident"
                  : `à partir de la ${hand}e case d’abord, et à défaut les plus hauts du manche`}
              </span>
            </label>
          )}
        </header>
        <div className="grid">
          {chords.map((chord) => (
            <ChordCard
              // La case change l'ordre des doigtés : la carte repart de son
              // premier plutôt que de garder le rang qu'on regardait, qui ne
              // désigne plus la même position.
              key={`${chord.roman}-${hand}`}
              instrument={instrument}
              root={chord.root}
              type={chord.type}
              name={chord.symbol}
              degree={chord.roman}
              hand={hand}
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
              key={`${root}-${hand}`}
              instrument={instrument}
              root={root}
              type={type}
              name={formatNote(root) + type.suffix}
              hand={hand}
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
  /** La case à partir de laquelle on veut voir l'accord. */
  hand: number;
}

function ChordCard({
  instrument,
  root,
  type,
  name,
  degree,
  hand,
}: ChordCardProps) {
  const shapes = shapesFrom(shapesFor(instrument, root, type), hand);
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
  const several = !gridless && shapes.length > 1;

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

      {/*
        Les autres façons de faire le même accord.

        Elles étaient déjà là — sous la forme de quatre pastilles grises de six
        pixels sur six, c'est-à-dire nulle part : personne ne vise ça du pouce,
        et rien ne disait que c'étaient des positions. C'est donc le diagramme
        entier qu'on touche pour passer à la suivante — la cible est ce qu'on
        regardait déjà — et le compte est écrit dessous, en toutes lettres.
      */}
      {several ? (
        <button
          type="button"
          className="card__diagram"
          aria-label={`${name}, position ${index + 1} sur ${shapes.length} — voir la suivante`}
          onClick={() => setPosition((index + 1) % shapes.length)}
        >
          <ChordDiagram
            instrument={instrument}
            root={root}
            type={type}
            shape={shapes[index]}
            label={`${frenchName(root)} ${type.label.toLowerCase()}, position ${index + 1}`}
          />
        </button>
      ) : (
        <ChordDiagram
          instrument={instrument}
          root={root}
          type={type}
          shape={gridless ? undefined : shapes[index]}
          label={`${frenchName(root)} ${type.label.toLowerCase()}${gridless ? "" : `, position ${index + 1}`}`}
        />
      )}

      {/* Le bouton dit déjà tout à un lecteur d'écran : ce qui suit n'est là
          que pour l'œil, et le répéter à voix haute serait du bruit. */}
      {several && (
        <p className="card__positions" aria-hidden="true">
          <span className="card__positionlabel">
            Position {index + 1}/{shapes.length}
          </span>
          <span className="card__dots">
            {shapes.map((_, candidate) => (
              <span
                key={candidate}
                className="card__position"
                data-on={candidate === index || undefined}
              />
            ))}
          </span>
        </p>
      )}
    </article>
  );
}
