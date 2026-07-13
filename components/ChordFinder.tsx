"use client";

import { useState } from "react";

import { ChordDiagram } from "@/components/ChordDiagram.tsx";
import { DegreeLegend } from "@/components/DegreeLegend.tsx";
import { FretPeek, type Picked } from "@/components/FretPeek.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { progressionsUsing } from "@/lib/progressions.ts";
import {
  CHORD_TYPES,
  DEGREES,
  FAMILY_LABELS,
  ROLES,
  chordDegrees,
  chordTypeById,
  formatNote,
  frenchName,
  keysContaining,
  scalesFor,
  type ChordFamily,
  type KeyMatch,
  type Note,
} from "@/lib/theory.ts";

const ROOTS: Note[] = [
  "C", "Db", "D", "Eb", "E", "F",
  "F#", "G", "Ab", "A", "Bb", "B",
];

const FAMILIES = Object.keys(FAMILY_LABELS) as ChordFamily[];

/**
 * Pourquoi certains accords n'ont aucun degré : ils ne sortent d'aucune gamme
 * majeure. Ce n'est pas un trou dans les données — c'est ce qu'ils sont.
 *
 * Chaque famille a sa raison ; le message par défaut vaut pour les autres.
 */
const OUTSIDE: Record<string, string> = {
  sus2:
    "Un sus n’empile pas des tierces : sa tierce est remplacée par la seconde. Il n’est donc ni majeur ni mineur, et n’occupe aucun degré. On s’en sert comme d’une couleur, à la place de l’accord de même fondamentale — un Dsus2 se pose là où un Ré irait.",
  sus4:
    "Un sus n’empile pas des tierces : sa tierce est remplacée par la quarte. Il n’est donc ni majeur ni mineur, et n’occupe aucun degré. Il sert surtout à retarder l’arrivée d’un accord : le sus4 se résout sur l’accord de même fondamentale.",
  "7sus4":
    "Comme tous les sus, il n’a pas de tierce, donc pas de degré propre. Il se pose sur le V, dont il retarde la tension : le 7sus4 se résout sur le 7 de même fondamentale.",
  aug:
    "La quinte augmentée n’existe dans aucune gamme majeure. L’accord augmenté est une tension pure, qu’on glisse en passage — souvent pour pousser vers l’accord suivant.",
  sixth:
    "Un accord de sixte a les mêmes notes qu’un m7 bâti sur sa sixte (Ré6 = les notes de Sim7). Il ne porte donc pas de degré propre : c’est une couleur qu’on pose sur le I ou le IV.",
  dim7:
    "Le diminué 7 empile quatre tierces mineures : il est parfaitement symétrique, donc il n’appartient à aucune tonalité. C’est un accord de passage, ou un remplaçant du V.",
  mmaj7:
    "Sa septième majeure ne sort d’aucune gamme majeure — elle vient du mineur harmonique. C’est le i d’une tonalité mineure, pas un degré du majeur.",
};

/** Ce qu'on dit des enrichis et des altérés, qui ne sont pas des degrés mais des couleurs. */
const OUTSIDE_BY_FAMILY: Record<string, string> = {
  enrichis:
    "Un enrichissement n’est pas un degré : c’est une couleur qu’on pose sur un degré existant. Cherche l’accord de base sous le même nom — un Dm9 se joue là où un Dm irait, en plus riche.",
  alteres:
    "Un accord altéré a une de ses notes haussée ou baissée : elle sort donc de la gamme, par construction. Ce sont les tensions du jazz. On les pose presque toujours sur le V, juste avant qu’il ne se résolve.",
  sixtes:
    "Une sixte s’ajoute à un accord existant sans en changer le degré. Cherche l’accord de base sous le même nom.",
};

function explainOutside(type: (typeof CHORD_TYPES)[number]): string {
  return (
    OUTSIDE[type.id] ??
    OUTSIDE_BY_FAMILY[type.family] ??
    "Cet accord ne sort d’aucune gamme majeure : il n’occupe donc aucun degré."
  );
}

export interface ChordFinderProps {
  instrument: Instrument;
  /**
   * L'accord cherché vit dans la page, pas ici : sans quoi un aller-retour par
   * le cercle le ferait oublier, alors que c'est justement le trajet qu'on fait.
   */
  root: Note;
  typeId: string;
  onPick: (root: Note, typeId: string) => void;
  /** Aller voir la tonalité trouvée sur le cercle, dans son orthographe. */
  onOpenKey: (index: number, tonic: Note) => void;
  /** Aller travailler la gamme qui va sur cet accord. */
  onOpenScale: (tonic: Note, scaleId: string) => void;
}

export function ChordFinder({
  instrument,
  root,
  typeId,
  onPick,
  onOpenKey,
  onOpenScale,
}: ChordFinderProps) {
  const type = chordTypeById(typeId);
  const matches = keysContaining(root, type);
  const scales = scalesFor(type);
  const name = formatNote(root) + type.suffix;

  return (
    <div className="finder">
      <section>
        <h2 className="finder__title">Quel est cet accord ?</h2>
        <p className="finder__hint">
          Choisis-le, et je te dis dans quelles tonalités il vit — donc quoi
          jouer avec.
        </p>

        <div className="chips" role="group" aria-label="Fondamentale">
          {ROOTS.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className="chip"
              aria-pressed={candidate === root}
              onClick={() => onPick(candidate, typeId)}
            >
              {formatNote(candidate)}
            </button>
          ))}
        </div>

        {FAMILIES.map((family) => (
          <div key={family} className="chips__group">
            <h3 className="chips__label">{FAMILY_LABELS[family]}</h3>
            <div className="chips" role="group" aria-label={FAMILY_LABELS[family]}>
              {CHORD_TYPES.filter((candidate) => candidate.family === family).map(
                (candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    className="chip"
                    aria-pressed={candidate.id === typeId}
                    onClick={() => onPick(root, candidate.id)}
                  >
                    {candidate.label}
                  </button>
                ),
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="found">
        <div className="found__head">
          <h3 className="found__name">{name}</h3>
          <ChordDiagram
            instrument={instrument}
            root={root}
            type={type}
            label={`${frenchName(root)} ${type.label.toLowerCase()}`}
          />
        </div>

        {/* Le rôle de chaque note : c'est la quinte diminuée qui fait le
            diminué, et la septième mineure qui fait la dominante. */}
        <ol className="roles">
          {chordDegrees(root, type).map((degree) => (
            <li
              key={degree.figure}
              className="role"
              data-root={degree.figure === "1" || undefined}
            >
              <span className="role__note">{formatNote(degree.note)}</span>
              <span className="role__figure">{degree.figure}</span>
              <span className="role__name">{degree.role}</span>
            </li>
          ))}
        </ol>

        {/* Ce qui rend jouables les accords qui n'ont aucun degré : ils n'ont
            pas de tonalité, mais ils ont une gamme. */}
        {scales.length > 0 && (
          <div className="found__scales">
            <h4 className="scale__label">Quoi jouer dessus</h4>
            <div className="chips">
              {scales.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  className="chip chip--scale"
                  onClick={() => onOpenScale(root, candidate.id)}
                >
                  {formatNote(root)} {candidate.name.toLowerCase()} →
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {matches.length > 0 ? (
        <section>
          <h3 className="finder__heading">
            {name} vit dans {matches.length === 1 ? "une tonalité" : `${matches.length} tonalités`}
          </h3>
          <div className="matches">
            {matches.map((match) => (
              <KeyCard
                key={match.tonic}
                match={match}
                instrument={instrument}
                onOpenKey={onOpenKey}
              />
            ))}
          </div>
        </section>
      ) : (
        <section className="orphan">
          <h3 className="finder__heading">{name} n’a pas de degré</h3>
          <p className="orphan__why">{explainOutside(type)}</p>
        </section>
      )}

      <DegreeLegend />
    </div>
  );
}

function KeyCard({
  match,
  instrument,
  onOpenKey,
}: {
  match: KeyMatch;
  instrument: Instrument;
  onOpenKey: (index: number, tonic: Note) => void;
}) {
  const meaning = DEGREES[match.degree];
  const progressions = progressionsUsing(match.degree);
  const [picked, setPicked] = useState<Picked | null>(null);

  return (
    <article className="match">
      <header className="match__head">
        <h4 className="match__key">{formatNote(match.tonic)} majeur</h4>
        <span className="match__roman" data-role={meaning.role}>
          {match.chord.roman}
        </span>
        <button
          type="button"
          className="match__open"
          onClick={() => onOpenKey(match.index, match.tonic)}
        >
          Voir sur le cercle
        </button>
      </header>

      <p className="match__role">
        <strong>{ROLES[meaning.role].label}</strong> — {meaning.what} Mêmes
        accords qu’en {formatNote(match.relativeMinor)} mineur, son relatif.
      </p>

      <h5 className="match__label">Les sept accords</h5>
      <ol className="strip__row strip__row--chords">
        {match.chords.map((chord) => (
          <li key={chord.roman}>
            <button
              type="button"
              className="chord"
              data-type={chord.type.id}
              data-current={chord.roman === match.chord.roman || undefined}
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
                        degree: chord.roman,
                      },
                )
              }
            >
              <span className="chord__symbol">{chord.symbol}</span>
              <span className="chord__roman">{chord.roman}</span>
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

      {progressions.length > 0 && (
        <>
          <h5 className="match__label">À jouer avec</h5>
          <ul className="progressions">
            {progressions.map((progression) => (
              <li key={progression.name} className="progression">
                <p className="progression__chords">
                  {progression.degrees.map((degree, step) => (
                    <span key={step}>
                      {step > 0 && <span className="progression__arrow">→</span>}
                      <span
                        className="progression__chord"
                        data-current={degree === match.degree || undefined}
                      >
                        {match.chords[degree].symbol}
                      </span>
                    </span>
                  ))}
                </p>
                <p className="progression__what">
                  <strong>{progression.name}</strong> — {progression.what}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

