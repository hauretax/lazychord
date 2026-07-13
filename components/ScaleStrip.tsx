"use client";

import { useEffect, useState } from "react";

import { DegreeLegend } from "@/components/DegreeLegend.tsx";
import { FretPeek, type Picked } from "@/components/FretPeek.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import {
  describeSignature,
  diatonicChords,
  formatNote,
  keySignature,
  majorScale,
  scaleTonic,
  signatureLetters,
  type ChordSize,
  type Note,
  type ScaleType,
} from "@/lib/theory.ts";

export interface ScaleStripProps {
  tonic: Note;
  /** L'instrument choisi dans le tiroir : c'est lui qui dessine l'aperçu. */
  instrument: Instrument;
  /** La gamme courante — celle que tous les onglets partagent. */
  scale: ScaleType;
  /** L'autre orthographe de la tonique, si le cran en a une. */
  enharmonic?: Note;
  onToggleEnharmonic: () => void;
  onOpenScale: () => void;
}

export function ScaleStrip({
  tonic,
  instrument,
  scale,
  enharmonic,
  onToggleEnharmonic,
  onOpenScale,
}: ScaleStripProps) {
  const [size, setSize] = useState<ChordSize>(3);
  const [picked, setPicked] = useState<Picked | null>(null);

  // Changer de tonalité, ou passer aux septièmes, retire de la ligne l'accord
  // qu'on regardait : l'aperçu se referme plutôt que de montrer un intrus.
  useEffect(() => setPicked(null), [tonic, size]);

  const notes = majorScale(tonic);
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

      {/* La gamme courante, rappelée ici : les onglets n'en partagent qu'une, et
          le cercle doit dire où l'on se tient dedans. Une gamme qui n'est mode
          de rien ne vit pas sur le cercle — on le dit plutôt que de le taire. */}
      {scale.id !== "ionien" && (
        <button type="button" className="strip__mode" onClick={onOpenScale}>
          {scale.parentDegree === undefined ? (
            <>
              Gamme courante :{" "}
              <strong>
                {formatNote(scaleTonic(tonic, scale))} {scale.name.toLowerCase()}
              </strong>{" "}
              — hors du cercle →
            </>
          ) : (
            <>
              Centré sur{" "}
              <strong>{formatNote(scaleTonic(tonic, scale))}</strong> —{" "}
              {scale.name.toLowerCase()} →
            </>
          )}
        </button>
      )}

      <h3 className="strip__label">Notes jouables</h3>
      <ol className="strip__row strip__row--notes">
        {notes.map((note, degree) => (
          <li key={note}>
            <button
              type="button"
              className="note"
              data-tonic={degree === 0 || undefined}
              aria-pressed={picked?.kind === "note" && picked.note === note}
              onClick={() => toggle({ kind: "note", note })}
            >
              {formatNote(note)}
            </button>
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
          <li key={chord.roman}>
            <button
              type="button"
              className="chord"
              data-type={chord.type.id}
              aria-pressed={
                picked?.kind === "chord" && picked.name === chord.symbol
              }
              onClick={() =>
                toggle({
                  kind: "chord",
                  root: chord.root,
                  type: chord.type,
                  name: chord.symbol,
                  degree: chord.roman,
                })
              }
            >
              <span className="chord__symbol">{chord.symbol}</span>
              <span className="chord__roman">{chord.roman}</span>
              <span className="chord__notes">
                {chord.notes.map(formatNote).join(" ")}
              </span>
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

      <DegreeLegend />
    </section>
  );

  /** Retaper sur ce qu'on regarde déjà referme l'aperçu. */
  function toggle(next: Picked) {
    setPicked((current) => (same(current, next) ? null : next));
  }
}

function same(a: Picked | null, b: Picked): boolean {
  if (!a || a.kind !== b.kind) return false;
  return a.kind === "note" && b.kind === "note"
    ? a.note === b.note
    : a.kind === "chord" && b.kind === "chord" && a.name === b.name;
}
