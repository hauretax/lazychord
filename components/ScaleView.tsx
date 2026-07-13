"use client";

import { useState } from "react";

import { FretPeek, type Picked } from "@/components/FretPeek.tsx";
import { Keyboard } from "@/components/Keyboard.tsx";
import { Neck } from "@/components/Neck.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import {
  MODES,
  diatonicChords,
  formatNote,
  modeDegrees,
  modeFormula,
  modeScale,
  parentKeyOf,
  type ChordSize,
  type Mode,
  type Note,
} from "@/lib/theory.ts";

/** Les douze toniques possibles, dans l'orthographe qu'on lit sur une grille. */
const ROOTS: Note[] = [
  "C", "Db", "D", "Eb", "E", "F",
  "F#", "G", "Ab", "A", "Bb", "B",
];

export interface ScaleViewProps {
  instrument: Instrument;
  /** La tonalité choisie sur le cercle — les sept notes. */
  keyTonic: Note;
  /** Le mode : où l'on pose son pied dans ces sept notes. */
  mode: Mode;
  onChangeMode: (id: string) => void;
  /** Choisir la tonique du mode déplace la tonalité sur le cercle. */
  onChangeTonic: (index: number, key: Note) => void;
}

export function ScaleView({
  instrument,
  keyTonic,
  mode,
  onChangeMode,
  onChangeTonic,
}: ScaleViewProps) {
  const [labels, setLabels] = useState<"degree" | "note">("degree");
  const [size, setSize] = useState<ChordSize>(4);
  const [picked, setPicked] = useState<Picked | null>(null);

  const scale = modeScale(keyTonic, mode);
  const degrees = modeDegrees(scale);
  const formula = modeFormula(scale);
  const tonic = scale[0];

  // Les accords de la gamme sont ceux de la tonalité — mêmes notes, mêmes
  // accords — simplement lus à partir de la tonique du mode.
  const chords = diatonicChords(keyTonic, size);
  const ordered = Array.from(
    { length: 7 },
    (_, index) => chords[(mode.degree + index) % 7],
  );

  const isIonian = mode.degree === 0;

  return (
    <div className="scale">
      <header>
        <h2 className="scale__title">
          {formatNote(tonic)} {mode.name.toLowerCase()}
        </h2>
        <p className="scale__lead">
          {isIonian ? (
            <>Les sept notes de {formatNote(keyTonic)} majeur.</>
          ) : (
            <>
              Les notes de <strong>{formatNote(keyTonic)} majeur</strong>,
              centrées sur <strong>{formatNote(tonic)}</strong>. Mêmes notes,
              même armure — seul le point de repos change.
            </>
          )}
        </p>
        <p className="scale__what">{mode.what}</p>
      </header>

      <section className="scale__picker">
        <h3 className="scale__label">Tonique</h3>
        <div className="chips" role="group" aria-label="Tonique de la gamme">
          {ROOTS.map((candidate) => {
            const parent = parentKeyOf(candidate, mode);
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

        <h3 className="scale__label">Mode</h3>
        <div className="chips" role="group" aria-label="Mode">
          {MODES.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              className="chip"
              aria-pressed={candidate.id === mode.id}
              onClick={() => onChangeMode(candidate.id)}
            >
              {candidate.name}
            </button>
          ))}
        </div>
      </section>

      <section className="scale__board">
        <div className="scale__boardhead">
          <h3 className="scale__label">
            {instrument.kind === "keyboard" ? "Sur le clavier" : "Sur le manche"}
          </h3>
          {instrument.kind === "fretted" && (
            <div className="switch switch--small" role="tablist" aria-label="Étiquettes">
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
            notes={scale}
            root={tonic}
            label={`${formatNote(tonic)} ${mode.name.toLowerCase()} sur le clavier`}
          />
        ) : (
          <Neck
            instrument={instrument}
            scale={scale}
            degrees={degrees}
            labels={labels}
            avoid={mode.avoid}
            caption={`${formatNote(tonic)} ${mode.name.toLowerCase()} — ${instrument.family} ${instrument.variant}`}
          />
        )}
      </section>

      <section className="scale__theory">
        <h3 className="scale__label">Les sept notes</h3>
        <ol className="degrees">
          {scale.map((note, index) => (
            <li
              key={note}
              className="degree"
              data-root={index === 0 || undefined}
              data-avoid={index === mode.avoid || undefined}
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
          <span className="scale__formulahint">T = un ton · ½ = un demi-ton</span>
        </p>

        {mode.avoid !== undefined && (
          <p className="scale__avoid">
            <strong>{degrees[mode.avoid]} ({formatNote(scale[mode.avoid])}) grince</strong>{" "}
            — {mode.avoidWhy}. Ce n’est pas une note interdite : on la traverse,
            on ne s’y pose pas.
          </p>
        )}
      </section>

      <section className="scale__chords">
        <div className="scale__boardhead">
          <h3 className="scale__label">Les accords de cette gamme</h3>
          <div className="switch switch--small" role="tablist" aria-label="Taille des accords">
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
                aria-pressed={picked?.kind === "chord" && picked.name === chord.symbol}
                onClick={() =>
                  setPicked((current) =>
                    current?.kind === "chord" && current.name === chord.symbol
                      ? null
                      : {
                          kind: "chord",
                          root: chord.root,
                          type: chord.type,
                          name: chord.symbol,
                          degree: `${index + 1}`,
                        },
                  )
                }
              >
                <span className="chord__symbol">{chord.symbol}</span>
                <span className="chord__roman">{index + 1}</span>
              </button>
            </li>
          ))}
        </ol>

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
