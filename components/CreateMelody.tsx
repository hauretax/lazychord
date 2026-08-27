"use client";

import {
  MELODY_ROWS,
  NOTE_LENGTHS,
  OCTAVES,
  intoBars,
  rowFigure,
  rowLabel,
  rowNote,
  rowPitch,
  stepAt,
  totalBeats,
  type Composition,
  type Lane,
  type MelodyNote,
} from "@/lib/composition.ts";
import { INSTRUMENTS, type Instrument } from "@/lib/instruments.ts";
import { positionInHand, positionsOfPitch } from "@/lib/shapes.ts";
import {
  chordPitchClasses,
  chordTypeById,
  formatNote,
  type Note,
} from "@/lib/theory.ts";

export interface CreateMelodyProps {
  composition: Composition;
  lane: Lane;
  /** L'instrument qui joue cette ligne : c'est lui qui a un manche, ou non. */
  instrument: Instrument;
  /** La case où se tient la main, celle que la tablature imprimera. */
  hand: number;
  /** L'altération que pose le crayon : -1, 0 ou +1. */
  pencil: number;
  /** La case qui sonne, en subdivisions, ou `null` à l'arrêt. */
  playingCell: number | null;
  /** La note qu'on tient, par sa case d'attaque, ou `null`. */
  picked: number | null;
  onLane: (lane: Lane) => void;
  onRemove: () => void;
  onPlace: (at: number, row: number) => void;
  /** Donner à la note tenue une nouvelle longueur, en cases. */
  onLength: (at: number, length: number) => void;
}

/**
 * Une ligne de mélodie, écrite pas à pas.
 *
 * Les colonnes sont les temps — les mêmes que ceux de la grille d'accords, à la
 * case près — et les lignes sont **les degrés de la gamme**, pas les douze
 * demi-tons. C'est la thèse de l'app : on compose *dans* une tonalité, et une
 * grille chromatique obligerait à savoir d'avance quelles touches sont dedans.
 *
 * Deux choses qu'on ne trouve nulle part ailleurs, et que l'app peut donner
 * gratuitement :
 *
 * - **la couleur harmonique** — sur chaque temps, l'app sait quel accord sonne.
 *   Les cases qui tombent sur une note de cet accord sont éclaircies : une note
 *   d'accord se **pose**, une note étrangère se **traverse**. C'est exactement ce
 *   que personne n'a en tête en écrivant une mélodie ;
 * - **l'altération ponctuelle** — le crayon ♭ / ♮ / ♯ permet de sortir de la
 *   gamme. Sans elle, les emprunts et les dominantes secondaires proposés côté
 *   accords n'auraient aucun écho dans la mélodie, et la ligne sonnerait à côté
 *   de sa propre grille.
 */
export function CreateMelody({
  composition,
  lane,
  instrument,
  hand,
  pencil,
  playingCell,
  picked,
  onLane,
  onRemove,
  onPlace,
  onLength,
}: CreateMelodyProps) {
  const { key, division } = composition;
  const total = totalBeats(composition.steps);
  const cells = total * division;

  const opens = new Set(
    intoBars(composition.steps, composition.bar).map((bar) => bar.beat),
  );

  // Les notes de l'accord qui sonne, temps par temps. On les calcule une fois :
  // huit lignes fois cent cases les redemanderaient huit cents fois.
  const tones = Array.from({ length: total }, (_, beat) => {
    const found = stepAt(composition.steps, beat);
    if (!found) return null;
    try {
      return new Set(
        chordPitchClasses(found.step.root, chordTypeById(found.step.typeId)),
      );
    } catch {
      return null;
    }
  });

  const rows = Array.from(
    { length: MELODY_ROWS },
    (_, row) => rowPitch(key, row) % 12,
  );
  /*
   * Chaque case sait quelle note l'occupe, et si elle en est le début.
   *
   * Une note tenue couvre plusieurs cases : sans cette carte, seule la case
   * d'attaque serait allumée et une blanche ressemblerait à une croche suivie
   * de silence — c'est-à-dire au contraire de ce qu'elle est.
   */
  /** La note qu'on tient, s'il y en a une dans cette ligne. */
  const held = picked === null ? null : lane.notes.find((n) => n.at === picked);

  /*
   * Où la note qu'on tient se pose sur le manche — à *tous* les endroits.
   *
   * La grille parle en degrés, ce qui est sa force : on compose dans une
   * tonalité, pas dans des cases. Mais la feuille qui sort de là, elle, doit
   * choisir une case, et elle en choisissait une sans jamais dire qu'il y en
   * avait quatre autres. Les voilà, avec celle que la tablature retiendra —
   * c'est le réglage « position » qui la déplace.
   */
  const places =
    held && instrument.kind === "fretted"
      ? positionsOfPitch(
          instrument,
          rowPitch(key, held.row, held.shift, lane.octave),
        )
      : [];
  const printed = positionInHand(places, hand);

  const written = new Map<number, { note: MelodyNote; head: boolean }>();
  for (const note of lane.notes) {
    const span = Math.max(1, note.length);
    for (let step = 0; step < span && note.at + step < cells; step++) {
      written.set(note.at + step, { note, head: step === 0 });
    }
  }

  return (
    <section className="create__lane" aria-label={`Ligne ${lane.name}`}>
      <header className="create__laneheader">
        <input
          type="text"
          className="create__lanename"
          value={lane.name}
          aria-label="Nom de la ligne"
          autoComplete="off"
          onChange={(event) => onLane({ ...lane, name: event.target.value })}
        />

        {/* L'instrument de la ligne : c'est lui qui fait un arrangement plutôt
            qu'une mélodie. « Suivre » garde le comportement d'avant, où la
            ligne sonne comme l'instrument qu'on regarde. */}
        <label className="create__lanefield">
          <span className="sr-only">Instrument de la ligne {lane.name}</span>
          <select
            className="create__select"
            value={lane.instrumentId ?? ""}
            onChange={(event) =>
              onLane({
                ...lane,
                instrumentId: event.target.value || undefined,
              })
            }
          >
            {/* Chaque libellé se préfixe de « Son : ». Replié, un menu
                n'affiche que l'option choisie — et « Suivre » posé à côté de
                « Grave » ne disait à personne qu'il s'agissait de
                l'instrument. Le préfixe rend la commande lisible sans
                réclamer une étiquette de plus dans une barre déjà pleine. */}
            <option value="">Son : comme l’app</option>
            {INSTRUMENTS.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                Son :{" "}
                {candidate.family === candidate.variant
                  ? candidate.family
                  : `${candidate.family} ${candidate.variant}`}
              </option>
            ))}
          </select>
        </label>

        <label className="create__lanefield">
          <span className="sr-only">Registre de la ligne</span>
          <select
            className="create__select"
            value={lane.octave}
            onChange={(event) =>
              onLane({ ...lane, octave: Number(event.target.value) })
            }
          >
            {OCTAVES.map((octave) => (
              <option key={octave} value={octave}>
                {OCTAVE_LABELS[octave]}
              </option>
            ))}
          </select>
        </label>

        <label className="create__lanefield">
          <span className="sr-only">Volume de la ligne {lane.name}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={lane.gain}
            aria-label={`Volume de la ligne ${lane.name}`}
            onChange={(event) =>
              onLane({ ...lane, gain: Number(event.target.value) })
            }
          />
        </label>

        <button
          type="button"
          className="create__toggle"
          aria-pressed={lane.muted}
          aria-label={`Couper la ligne ${lane.name}`}
          onClick={() => onLane({ ...lane, muted: !lane.muted })}
        >
          Muet
        </button>

        <button
          type="button"
          className="create__remove"
          aria-label={`Supprimer la ligne ${lane.name}`}
          onClick={onRemove}
        >
          Supprimer
        </button>
      </header>

      <div className="create__lanerows" data-muted={lane.muted || undefined}>
        {/* De haut en bas : l'aigu au-dessus, comme sur une portée. */}
        {Array.from({ length: MELODY_ROWS }, (_, index) => {
          const row = MELODY_ROWS - 1 - index;
          return (
            <div key={row} className="create__band create__band--melody">
              <span className="create__rowlabel create__rowlabel--degree">
                {rowLabel(key, row)}
              </span>
              {Array.from({ length: cells }, (_, at) => {
                const beat = Math.floor(at / division);
                const held = written.get(at);
                const note = held?.note;
                const on = note?.row === row;
                // Une case tenue se distingue de l'attaque : elle ne porte ni
                // altération ni bord gauche, et l'oreille du lecteur y voit un
                // son qui dure plutôt qu'un son de plus.
                const tail = on && !held!.head;
                return (
                  <button
                    key={at}
                    type="button"
                    className="create__cell"
                    data-on={on || undefined}
                    data-hold={tail || undefined}
                    /* L'attaque d'une note qui se prolonge, et elle seule : deux
                       notes d'une case posées côte à côte se soudaient sinon, et
                       ressemblaient trait pour trait à une seule note tenue. */
                    data-lead={
                      (on && !tail && Math.max(1, note!.length) > 1) ||
                      undefined
                    }
                    data-picked={
                      (on && picked === note!.at && !tail) || undefined
                    }
                    data-shift={
                      on && !tail && note!.shift !== 0 ? note!.shift : undefined
                    }
                    data-chord={tones[beat]?.has(rows[row]) || undefined}
                    data-beat={at % division === 0 || undefined}
                    data-bar={
                      (at % division === 0 && opens.has(beat)) || undefined
                    }
                    data-now={playingCell === at || undefined}
                    aria-pressed={on}
                    aria-label={cellLabel(
                      key,
                      row,
                      beat,
                      at % division,
                      division,
                    )}
                    onClick={() => onPlace(at, row)}
                  >
                    {on && !tail && note!.shift !== 0
                      ? note!.shift > 0
                        ? "♯"
                        : "♭"
                      : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/*
        La longueur de la note qu'on tient.

        Elle n'apparaît qu'une note choisie, et non en permanence : une rangée
        de boutons inertes sous chaque ligne dirait qu'on peut faire quelque
        chose là où il n'y a rien à faire. Le vocabulaire est celui de la durée
        d'un accord, juste au-dessus — même geste, même endroit.
      */}
      {held && (
        <div className="create__lanelength">
          <span className="create__lengthlabel">Longueur</span>
          <div
            className="create__lengths"
            role="group"
            aria-label="Longueur de la note"
          >
            {NOTE_LENGTHS.map((length) => (
              <button
                key={length}
                type="button"
                className="create__length"
                aria-pressed={Math.max(1, held.length) === length}
                aria-label={lengthLabel(length, division)}
                onClick={() => onLength(held.at, length)}
              >
                {length}
              </button>
            ))}
          </div>
          <span className="create__lengthwhat">
            {lengthLabel(Math.max(1, held.length), division)}
          </span>
        </div>
      )}

      {held && places.length > 0 && (
        <div className="create__lanelength">
          <span className="create__lengthlabel">Sur le manche</span>
          <ul className="create__places">
            {places.map((place) => (
              <li
                key={`${place.string}-${place.fret}`}
                className="create__place"
                data-printed={place === printed || undefined}
              >
                {place.fret === 0 ? "à vide" : `case ${place.fret}`}
                <span className="create__placestring">
                  corde {instrument.strings.length - place.string}
                </span>
              </li>
            ))}
          </ul>
          <span className="create__lengthwhat">
            {places.length === 1
              ? "le seul endroit du manche"
              : `${places.length} endroits — la tablature imprime le premier à partir de la position choisie`}
          </span>
        </div>
      )}

      <p className="create__lanehint">
        Crayon <strong>{pencil === 0 ? "♮" : pencil > 0 ? "♯" : "♭"}</strong> —
        les cases claires sont les notes de l’accord qui sonne : elles se
        posent, les autres se traversent. Touche une note pour la tenir, puis
        règle sa longueur ; touche-la une seconde fois pour l’effacer.
      </p>
    </section>
  );
}

/**
 * La durée en toutes lettres.
 *
 * Un chiffre de cases ne dit rien à personne : « 4 » vaut une noire en croches
 * et une blanche en doubles. On donne donc la valeur musicale, qui elle ne
 * dépend pas du réglage de la grille.
 */
function lengthLabel(length: number, division: number): string {
  const beats = length / Math.max(1, division);
  const names: Record<string, string> = {
    "0.25": "double croche",
    "0.5": "croche",
    "0.75": "croche pointée",
    "1": "noire",
    "1.5": "noire pointée",
    "2": "blanche",
    "3": "blanche pointée",
    "4": "ronde",
  };
  const name = names[String(beats)];
  // La virgule décimale, et non le point : « 0.5 temps » n'est pas du français.
  const temps =
    beats === 1 ? "1 temps" : `${beats.toLocaleString("fr-FR")} temps`;
  return name ? `${name}, ${temps}` : temps;
}

const OCTAVE_LABELS: Record<number, string> = {
  [-1]: "Grave",
  0: "Médium",
  1: "Aigu",
};

/** Un lecteur d'écran doit savoir *où* il est : quel degré, quel temps. */
function cellLabel(
  key: Note,
  row: number,
  beat: number,
  offset: number,
  division: number,
): string {
  const place =
    division === 1 || offset === 0
      ? `temps ${beat + 1}`
      : `temps ${beat + 1}, case ${offset + 1}`;
  return `${rowFigure(row)}, ${formatNote(rowNote(key, row))}, ${place}`;
}
