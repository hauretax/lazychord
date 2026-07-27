"use client";

import { placeIn } from "@/lib/create.ts";
import { intoBars, type Composition, type Step } from "@/lib/composition.ts";
import { chordTypeById, formatNote, frenchName } from "@/lib/theory.ts";

/**
 * Toutes les bandes de la feuille — mesures, accords, mélodie, paroles —
 * partagent la même largeur de case et le même départ. C'est ce qui fait qu'une
 * syllabe se lit sous l'accord qui la porte, et pas à côté.
 *
 * Le premier élément de chaque bande est son étiquette, collée à gauche
 * (`position: sticky`) : elle reste lisible quand on fait défiler huit mesures
 * du pouce, sans décaler les cases puisque toutes les bandes la portent.
 */
export interface CreateRulerProps {
  composition: Composition;
}

export function CreateRuler({ composition }: CreateRulerProps) {
  const bars = intoBars(composition.steps, composition.bar);

  return (
    <div className="create__band create__band--ruler">
      <span className="create__rowlabel" aria-hidden="true">
        Mesure
      </span>
      {bars.map((bar) => (
        <span
          key={bar.number}
          className="create__barmark"
          style={{ gridColumn: `span ${bar.beats * composition.division}` }}
        >
          {bar.number}
        </span>
      ))}
    </div>
  );
}

export interface CreateGridProps {
  composition: Composition;
  /** L'accord qu'on regarde : celui dont on voit le doigté, et d'où l'on part. */
  selected: number | null;
  /** L'accord qui sonne en ce moment. */
  playingIndex: number | null;
  onSelect: (index: number) => void;
}

/** La grille d'accords : une case par accord, large comme sa durée. */
export function CreateGrid({
  composition,
  selected,
  playingIndex,
  onSelect,
}: CreateGridProps) {
  const bars = intoBars(composition.steps, composition.bar);
  const opens = new Set(bars.map((bar) => bar.beat));

  let beat = 0;

  return (
    <div className="create__band create__band--chords">
      <span className="create__rowlabel" aria-hidden="true">
        Accords
      </span>
      {composition.steps.map((step, index) => {
        const at = beat;
        beat += step.beats;
        return (
          <StepCell
            key={step.id}
            composition={composition}
            step={step}
            index={index}
            bar={opens.has(at)}
            selected={index === selected}
            sounding={index === playingIndex}
            onSelect={onSelect}
          />
        );
      })}
    </div>
  );
}

function StepCell({
  composition,
  step,
  index,
  bar,
  selected,
  sounding,
  onSelect,
}: {
  composition: Composition;
  step: Step;
  index: number;
  bar: boolean;
  selected: boolean;
  sounding: boolean;
  onSelect: (index: number) => void;
}) {
  const type = safeType(step.typeId);
  const symbol = formatNote(step.root) + type.suffix;
  const place = placeIn(composition.key, { root: step.root, type });

  return (
    <button
      type="button"
      className="create__step"
      data-bar={bar || undefined}
      data-now={sounding || undefined}
      data-outside={!place.diatonic || undefined}
      data-role={place.role}
      aria-pressed={selected}
      aria-label={`${frenchName(step.root)} ${type.label.toLowerCase()}, ${step.beats} temps`}
      style={{ gridColumn: `span ${step.beats * composition.division}` }}
      onClick={() => onSelect(index)}
    >
      <span className="create__stepsymbol">{symbol}</span>
      <span className="create__stepfigure">
        {place.figure || "hors tonalité"}
      </span>
    </button>
  );
}

/** Un type d'accord disparu ne doit pas faire tomber la feuille entière. */
function safeType(id: string) {
  try {
    return chordTypeById(id);
  } catch {
    return chordTypeById("major");
  }
}
