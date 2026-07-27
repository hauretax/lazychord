"use client";

import { useState } from "react";

import { FretPeek, type Picked } from "@/components/FretPeek.tsx";
import { Keyboard } from "@/components/Keyboard.tsx";
import { Neck } from "@/components/Neck.tsx";
import { SaxChart } from "@/components/SaxChart.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import {
  SCALES,
  SCALE_FAMILY_LABELS,
  chordsPlayableWith,
  diatonicChords,
  formatNote,
  parentKeyOf,
  scaleDegrees,
  scaleFormula,
  scaleNotes,
  scaleTonic,
  type ChordSize,
  type Note,
  type ScaleFamily,
  type ScaleType,
} from "@/lib/theory.ts";

/** Les douze toniques possibles, dans l'orthographe qu'on lit sur une grille. */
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

const FAMILIES = Object.keys(SCALE_FAMILY_LABELS) as ScaleFamily[];

export interface ScaleViewProps {
  instrument: Instrument;
  /** La tonalité choisie sur le cercle. */
  keyTonic: Note;
  scale: ScaleType;
  onChangeScale: (id: string) => void;
  /** Choisir la tonique déplace la tonalité sur le cercle. */
  onChangeTonic: (index: number, key: Note) => void;
}

export function ScaleView({
  instrument,
  keyTonic,
  scale,
  onChangeScale,
  onChangeTonic,
}: ScaleViewProps) {
  const [labels, setLabels] = useState<"degree" | "note">("degree");
  const [size, setSize] = useState<ChordSize>(4);
  const [picked, setPicked] = useState<Picked | null>(null);

  const tonic = scaleTonic(keyTonic, scale);
  const notes = scaleNotes(tonic, scale);
  const degrees = scaleDegrees(scale);
  const formula = scaleFormula(scale);

  const isMode = scale.parentDegree !== undefined;
  const isIonian = scale.parentDegree === 0;

  // Les accords de la gamme : ceux de la tonalité, lus à partir de la tonique du
  // mode. Une gamme qui n'est mode de rien n'en a pas — elle se pose sur des
  // accords, elle n'en engendre pas une tonalité.
  const chords = isMode ? diatonicChords(keyTonic, size) : [];
  const ordered = isMode
    ? Array.from(
        { length: 7 },
        (_, index) => chords[(scale.parentDegree! + index) % 7],
      )
    : [];

  const playable = chordsPlayableWith(scale);

  const pick = (next: Picked) =>
    setPicked((current) =>
      current?.kind === "chord" &&
      next.kind === "chord" &&
      current.name === next.name
        ? null
        : next,
    );

  return (
    <div className="scale">
      <header>
        <h2 className="scale__title">
          {formatNote(tonic)} {scale.name.toLowerCase()}
        </h2>
        {/* En paysage, cette prose passe à côté du manche au lieu de le
            repousser sous la ligne de flottaison (voir `globals.css`). */}
        <div className="scale__prose">
          <p className="scale__lead">
            {isIonian ? (
              <>Les sept notes de {formatNote(keyTonic)} majeur.</>
            ) : isMode ? (
              <>
                Les notes de <strong>{formatNote(keyTonic)} majeur</strong>,
                centrées sur <strong>{formatNote(tonic)}</strong>. Mêmes notes,
                même armure — seul le point de repos change.
              </>
            ) : (
              <>
                {notes.length} notes. Cette gamme n’est le mode d’aucune
                tonalité : elle ne vit pas sur le cercle, et c’est justement ce
                qui la rend utile là où plus rien d’autre ne marche.
              </>
            )}
          </p>
          <p className="scale__what">{scale.what}</p>
        </div>
      </header>

      <section className="scale__picker">
        <h3 className="scale__label">Tonique</h3>
        <div className="chips" role="group" aria-label="Tonique de la gamme">
          {ROOTS.map((candidate) => {
            const parent = parentKeyOf(candidate, scale);
            return (
              <button
                key={candidate}
                type="button"
                className="chip"
                aria-pressed={
                  formatNote(candidate) === formatNote(tonic) || undefined
                }
                onClick={() => onChangeTonic(parent.index, parent.key)}
              >
                {formatNote(candidate)}
              </button>
            );
          })}
        </div>

        {FAMILIES.map((family) => (
          <div key={family} className="chips__group">
            <h3 className="chips__label">{SCALE_FAMILY_LABELS[family]}</h3>
            <div
              className="chips"
              role="group"
              aria-label={SCALE_FAMILY_LABELS[family]}
            >
              {SCALES.filter((candidate) => candidate.family === family).map(
                (candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    className="chip"
                    aria-pressed={candidate.id === scale.id}
                    onClick={() => onChangeScale(candidate.id)}
                  >
                    {candidate.name}
                  </button>
                ),
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="scale__board">
        <div className="scale__boardhead">
          <h3 className="scale__label">
            {instrument.kind === "keyboard"
              ? "Sur le clavier"
              : instrument.kind === "wind"
                ? "Doigté par doigté"
                : "Sur le manche"}
          </h3>
          {instrument.kind === "fretted" && (
            <div
              className="switch switch--small"
              role="tablist"
              aria-label="Étiquettes"
            >
              <button
                type="button"
                role="tab"
                className="switch__option"
                aria-selected={labels === "degree"}
                onClick={() => setLabels("degree")}
              >
                Degrés
              </button>
              <button
                type="button"
                role="tab"
                className="switch__option"
                aria-selected={labels === "note"}
                onClick={() => setLabels("note")}
              >
                Notes
              </button>
            </div>
          )}
        </div>

        {instrument.kind === "keyboard" ? (
          <Keyboard
            notes={notes}
            root={tonic}
            label={`${formatNote(tonic)} ${scale.name.toLowerCase()} sur le clavier`}
          />
        ) : instrument.kind === "wind" ? (
          /* Une gamme au saxophone ne se voit pas d'un coup d'œil comme sur un
             manche : elle se déroule. C'est aussi comme ça qu'on l'apprend. */
          <SaxChart notes={notes} transpose={instrument.transpose ?? 0} />
        ) : (
          <Neck
            instrument={instrument}
            scale={notes}
            degrees={degrees}
            labels={labels}
            avoid={scale.avoid}
            caption={`${formatNote(tonic)} ${scale.name.toLowerCase()} — ${instrument.family} ${instrument.variant}`}
          />
        )}
      </section>

      <section className="scale__theory">
        <h3 className="scale__label">
          {notes.length === 7 ? "Les sept notes" : `Les ${notes.length} notes`}
        </h3>
        <ol className="degrees">
          {notes.map((note, index) => (
            <li
              key={`${note}-${index}`}
              className="degree"
              data-root={index === 0 || undefined}
              data-avoid={index === scale.avoid || undefined}
            >
              <span className="degree__figure">{degrees[index]}</span>
              <span className="degree__note">{formatNote(note)}</span>
            </li>
          ))}
        </ol>

        <p className="scale__formula">
          <span className="scale__formulalabel">Formule</span>
          {formula.map((step, index) => (
            <span key={index} className="scale__step">
              {step}
            </span>
          ))}
          <span className="scale__formulahint">
            T = un ton · ½ = un demi-ton
          </span>
        </p>

        {scale.avoid !== undefined && (
          <p className="scale__avoid">
            <strong>
              {degrees[scale.avoid]} ({formatNote(notes[scale.avoid])}) grince
            </strong>{" "}
            — {scale.avoidWhy}. Ce n’est pas une note interdite : on la
            traverse, on ne s’y pose pas.
          </p>
        )}
      </section>

      <section className="scale__chords">
        {isMode && (
          <>
            <div className="scale__boardhead">
              <h3 className="scale__label">Les accords de cette gamme</h3>
              <div
                className="switch switch--small"
                role="tablist"
                aria-label="Taille des accords"
              >
                <button
                  type="button"
                  role="tab"
                  className="switch__option"
                  aria-selected={size === 3}
                  onClick={() => setSize(3)}
                >
                  Triades
                </button>
                <button
                  type="button"
                  role="tab"
                  className="switch__option"
                  aria-selected={size === 4}
                  onClick={() => setSize(4)}
                >
                  7<sup>es</sup>
                </button>
              </div>
            </div>

            <ol className="strip__row strip__row--chords">
              {ordered.map((chord, index) => (
                <li key={chord.roman}>
                  <button
                    type="button"
                    className="chord"
                    data-type={chord.type.id}
                    data-current={index === 0 || undefined}
                    aria-pressed={
                      picked?.kind === "chord" && picked.name === chord.symbol
                    }
                    onClick={() =>
                      pick({
                        kind: "chord",
                        root: chord.root,
                        type: chord.type,
                        name: chord.symbol,
                        degree: `${index + 1}`,
                      })
                    }
                  >
                    <span className="chord__symbol">{chord.symbol}</span>
                    <span className="chord__roman">{index + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}

        {/* La question que se pose vraiment celui qui travaille une gamme :
            « bon, et je la pose sur quoi ? » Pour les pentatoniques, la blues ou
            l'altérée — qui ne sont modes de rien — c'est la seule qui vaille. */}
        {playable.length > 0 && (
          <>
            <h3 className="scale__label scale__label--spaced">
              Sur quels accords la jouer
            </h3>
            <div className="chips">
              {playable.map((type) => {
                const name = formatNote(tonic) + type.suffix;
                return (
                  <button
                    key={type.id}
                    type="button"
                    className="chip"
                    aria-pressed={
                      picked?.kind === "chord" && picked.name === name
                    }
                    onClick={() =>
                      pick({ kind: "chord", root: tonic, type, name })
                    }
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {picked && (
          <FretPeek
            instrument={instrument}
            picked={picked}
            onClose={() => setPicked(null)}
          />
        )}
      </section>
    </div>
  );
}
