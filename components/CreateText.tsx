"use client";

import { useRef } from "react";

import {
  intoBars,
  totalBeats,
  type Composition,
  type TextKind,
} from "@/lib/composition.ts";

/**
 * Le texte accroché à la grille : les paroles, temps par temps, et les repères,
 * mesure par mesure.
 *
 * **Une seule mécanique pour les deux.** Une parole et un repère sont la même
 * chose — un texte posé à un temps — et monter deux systèmes aurait coûté deux
 * fois le code pour la même fonction. Seule la bande diffère, parce que les deux
 * ne se lisent pas pareil : un repère nomme un endroit du morceau et se pose
 * donc au début d'une mesure, au-dessus de tout ; une syllabe tombe sur un temps
 * précis et se lit sous l'accord qui la porte, comme sur une feuille de
 * chansonnier.
 *
 * **Le mot qui déborde.** C'est le vrai problème de mise en page. Trois issues :
 * élargir la case — mais alors la largeur ne dit plus la durée, et l'alignement
 * ment ; couper le mot — mais on ne peut plus le relire ; ou laisser le champ
 * déborder de sa case. On a choisi la troisième, à une condition : il ne déborde
 * **qu'au moment où on l'écrit**. Un champ au repos est rogné par une ellipse et
 * garde sa largeur exacte ; un champ actif passe au-dessus de ses voisins sans
 * pousser une seule colonne. La grille ne bouge jamais, et rien n'est illisible.
 */
interface Slot {
  /** Le temps où le texte se pose. */
  at: number;
  /** Sa largeur, en cases. */
  span: number;
  /** Ouvre-t-il une mesure ? */
  bar: boolean;
  /** Sonne-t-il en ce moment ? */
  now: boolean;
  /** Ce qu'un lecteur d'écran annonce : « Texte du temps 3, mesure 2 ». */
  hint: string;
}

interface TextBandProps {
  kind: TextKind;
  label: string;
  placeholder: string;
  slots: Slot[];
  composition: Composition;
  onChange: (at: number, kind: TextKind, value: string) => void;
}

function TextBand({
  kind,
  label,
  placeholder,
  slots,
  composition,
  onChange,
}: TextBandProps) {
  const band = useRef<HTMLDivElement>(null);

  const text = (at: number) =>
    composition.texts.find((entry) => entry.kind === kind && entry.at === at)
      ?.text ?? "";

  /**
   * On écrit une chanson en enfilant des mots : la touche Entrée passe au temps
   * suivant sans lâcher le clavier, et Maj+Entrée revient en arrière. La touche
   * Tab, elle, fait déjà l'affaire toute seule — les champs sont dans l'ordre.
   */
  const jump = (from: number, step: number) => {
    const fields = Array.from(
      band.current?.querySelectorAll<HTMLInputElement>("input[data-at]") ?? [],
    );
    const index = fields.findIndex(
      (field) => Number(field.dataset.at) === from,
    );
    fields[index + step]?.focus();
  };

  return (
    <div className={`create__band create__band--${kind}`} ref={band}>
      <span className="create__rowlabel" aria-hidden="true">
        {label}
      </span>
      {slots.map((slot) => (
        <span
          key={slot.at}
          className="create__textcell"
          data-bar={slot.bar || undefined}
          data-now={slot.now || undefined}
          style={{ gridColumn: `span ${slot.span}` }}
        >
          <input
            type="text"
            className="create__text"
            data-at={slot.at}
            value={text(slot.at)}
            /* Le mot rogné reste lisible d'un survol, et entier dès qu'on y entre. */
            title={text(slot.at) || undefined}
            placeholder={placeholder}
            aria-label={slot.hint}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            onChange={(event) => onChange(slot.at, kind, event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              jump(slot.at, event.shiftKey ? -1 : 1);
            }}
          />
        </span>
      ))}
    </div>
  );
}

export interface CreateTextProps {
  composition: Composition;
  /** Le temps qui sonne, ou `null` à l'arrêt. */
  playingBeat: number | null;
  onChange: (at: number, kind: TextKind, value: string) => void;
}

/** La bande des repères : « couplet », « refrain », « pont ». Une par mesure. */
export function CreateMarks({
  composition,
  playingBeat,
  onChange,
}: CreateTextProps) {
  const slots = intoBars(composition.steps, composition.bar).map((bar) => ({
    at: bar.beat,
    span: bar.beats * composition.division,
    bar: true,
    now:
      playingBeat !== null &&
      playingBeat >= bar.beat &&
      playingBeat < bar.beat + bar.beats,
    hint: `Repère de la mesure ${bar.number}`,
  }));

  return (
    <TextBand
      kind="repere"
      label="Repères"
      placeholder="couplet…"
      slots={slots}
      composition={composition}
      onChange={onChange}
    />
  );
}

/** La bande des paroles : une syllabe par temps, sous l'accord qui la porte. */
export function CreateLyrics({
  composition,
  playingBeat,
  onChange,
}: CreateTextProps) {
  const bars = intoBars(composition.steps, composition.bar);
  const total = totalBeats(composition.steps);

  const slots = Array.from({ length: total }, (_, beat) => {
    // La dernière mesure ouverte avant ce temps : c'est la sienne.
    const bar =
      [...bars].reverse().find((candidate) => candidate.beat <= beat) ??
      bars[0];
    return {
      at: beat,
      span: composition.division,
      bar: bar !== undefined && bar.beat === beat,
      now: playingBeat === beat,
      hint: bar
        ? `Texte du temps ${beat - bar.beat + 1}, mesure ${bar.number}`
        : `Texte du temps ${beat + 1}`,
    };
  });

  return (
    <TextBand
      kind="parole"
      label="Paroles"
      placeholder="·"
      slots={slots}
      composition={composition}
      onChange={onChange}
    />
  );
}
