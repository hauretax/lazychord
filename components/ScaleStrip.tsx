"use client";

import { useState } from "react";

import { DegreeLegend } from "@/components/DegreeLegend.tsx";
import {
  describeSignature,
  diatonicChords,
  formatNote,
  keySignature,
  majorScale,
  signatureLetters,
  type ChordSize,
  type Note,
} from "@/lib/theory.ts";

export interface ScaleStripProps {
  tonic: Note;
  /** L'autre orthographe de la tonique, si le cran en a une. */
  enharmonic?: Note;
  onToggleEnharmonic: () => void;
}

export function ScaleStrip({
  tonic,
  enharmonic,
  onToggleEnharmonic,
}: ScaleStripProps) {
  const [size, setSize] = useState<ChordSize>(3);

  const scale = majorScale(tonic);
  const chords = diatonicChords(tonic, size);
  const letters = signatureLetters(tonic);
  const symbol = keySignature(tonic) >= 0 ? "♯" : "♭";

  return (
    <section className="strip" aria-live="polite">
      <header className="strip__header">
        <h2 className="strip__title">{formatNote(tonic)} majeur</h2>
        <p className="strip__signature">
          {describeSignature(tonic)}
          {letters.length > 0 && (
            <span className="strip__letters">
              {letters.map((letter) => `${letter}${symbol}`).join(" ")}
            </span>
          )}
        </p>
        {enharmonic && (
          <button
            type="button"
            className="strip__swap"
            onClick={onToggleEnharmonic}
          >
            ↔ écrire {formatNote(enharmonic)}
          </button>
        )}
      </header>

      <h3 className="strip__label">Notes jouables</h3>
      <ol className="strip__row strip__row--notes">
        {scale.map((note, degree) => (
          <li key={note} className="note" data-tonic={degree === 0 || undefined}>
            {formatNote(note)}
          </li>
        ))}
      </ol>

      <div className="strip__labels">
        <h3 className="strip__label">Accords de la tonalité</h3>
        {/* Empiler une tierce de plus donne les accords de septième. Le degré,
            lui, ne bouge pas : le V reste le V, qu'on le joue Sol ou Sol7. */}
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
        {chords.map((chord) => (
          <li key={chord.roman} className="chord" data-type={chord.type.id}>
            <span className="chord__symbol">{chord.symbol}</span>
            <span className="chord__roman">{chord.roman}</span>
            <span className="chord__notes">
              {chord.notes.map(formatNote).join(" ")}
            </span>
          </li>
        ))}
      </ol>

      <DegreeLegend />
    </section>
  );
}
