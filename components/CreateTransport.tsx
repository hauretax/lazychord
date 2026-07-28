"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  playChord,
  playPitches,
  resetChaining,
  stopAll,
  timbreOf,
  unlock,
} from "@/lib/audio.ts";
import {
  BARS,
  DIVISIONS,
  TEMPO_MAX,
  TEMPO_MIN,
  eventsOf,
  totalBeats,
  type Composition,
  type SoundEvent,
} from "@/lib/composition.ts";
import { instrumentById, type Instrument } from "@/lib/instruments.ts";
import { chordTypeById } from "@/lib/theory.ts";

/**
 * La fenêtre programmée d'avance, en secondes.
 *
 * Assez large pour absorber un réveil manqué — un onglet qui bronche, un
 * ramasse-miettes qui passe — assez courte pour qu'un changement de tempo ou de
 * ligne coupée s'entende tout de suite.
 */
const LOOKAHEAD = 0.15;

/** Le réveil de l'ordonnanceur, en millisecondes. */
const TICK = 25;

export interface Transport {
  playing: boolean;
  /** La position dans la grille, en temps. `null` à l'arrêt. */
  position: number | null;
  loop: boolean;
  toggle: () => void;
  stop: () => void;
  setLoop: (next: boolean) => void;
}

/**
 * L'horloge du morceau.
 *
 * **On ne bat pas la mesure au `setInterval`.** Un minuteur JavaScript dérive de
 * quelques millisecondes à chaque réveil, et sur une grille qui tourne en boucle
 * la mélodie finit par glisser sous les accords. Le minuteur ne sert donc qu'à
 * se réveiller : ce qu'il fait, c'est **programmer à l'avance** les sons de la
 * fenêtre suivante sur l'horloge audio, qui, elle, ne dérive pas. Chaque son
 * part avec un `delay` calculé au moment où on le confie au moteur.
 *
 * La position, elle, avance en **temps** et non en secondes — de sorte qu'un
 * changement de tempo en pleine écoute accélère la suite sans faire sauter le
 * morceau à un autre endroit.
 */
export function useTransport(
  composition: Composition,
  instrument: Instrument,
): Transport {
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [position, setPosition] = useState<number | null>(null);

  /*
   * Ce que l'ordonnanceur relit à chaque réveil. Il passe par une référence, et
   * non par les dépendances de l'effet : sans quoi ajouter un accord ou pousser
   * le tempo redémarrerait la lecture depuis le début, ce qui est précisément le
   * geste qu'on fait le plus en composant.
   */
  const live = useRef({ composition, instrument, loop });
  useEffect(() => {
    live.current = { composition, instrument, loop };
  });

  useEffect(() => {
    if (!playing) return;

    /** Où l'oreille en est, en temps depuis le début — sans jamais reboucler. */
    let beat = 0;
    /** Jusqu'où les sons sont déjà confiés au moteur, en temps. */
    let scheduled = 0;
    /** La dernière case affichée : on ne redessine la grille que quand elle change. */
    let cell = -1;
    let last = performance.now();

    const tick = () => {
      const current = live.current;
      const total = totalBeats(current.composition.steps);
      if (total <= 0) {
        setPlaying(false);
        return;
      }

      const now = performance.now();
      const perBeat = 60 / current.composition.tempo;
      beat += (now - last) / 1000 / perBeat;
      last = now;

      if (!current.loop && beat >= total) {
        setPlaying(false);
        return;
      }

      const until = beat + LOOKAHEAD / perBeat;
      for (const event of eventsOf(current.composition)) {
        // Les tours de boucle qui tombent dans la fenêtre : zéro ou un, presque
        // toujours. On les calcule plutôt que de les parcourir, sinon la
        // vingtième reprise coûterait vingt fois la première.
        const from = Math.max(0, Math.ceil((scheduled - event.beat) / total));
        const to = current.loop
          ? (until - event.beat) / total
          : Math.min(1, (until - event.beat) / total);

        for (let turn = from; turn < to; turn++) {
          const at = event.beat + turn * total;
          sound(
            event,
            Math.max(0, (at - beat) * perBeat),
            perBeat,
            current.instrument,
          );
        }
      }
      scheduled = Math.max(scheduled, until);

      const next = Math.floor((beat % total) * current.composition.division);
      if (next !== cell) {
        cell = next;
        setPosition(beat % total);
      }
    };

    const timer = window.setInterval(tick, TICK);
    tick();

    return () => {
      window.clearInterval(timer);
      // Sans ça, changer d'onglet laisse la grille sonner dans le vide.
      stopAll();
      setPosition(null);
    };
  }, [playing]);

  const toggle = useCallback(() => {
    // Le geste de l'utilisateur est la seule occasion où un navigateur mobile
    // accepte de réveiller le son. Elle ne se représentera pas.
    unlock();
    // Le premier accord ne s'enchaîne avec rien : sans cette remise à zéro, sa
    // position dépendrait de ce qu'on a écouté avant, et le même morceau ne
    // repartirait jamais deux fois pareil.
    resetChaining();
    setPlaying((current) => !current);
  }, []);

  const stop = useCallback(() => setPlaying(false), []);

  return { playing, position, loop, toggle, stop, setLoop };
}

/**
 * Un évènement, confié au moteur.
 *
 * Les accords passent par `playChord`, qui choisit le voicing du vrai doigté et
 * gratte les cordes ; une note de mélodie n'a rien à gratter et part par
 * `playPitches`, à sa durée écrite près.
 */
function sound(
  event: SoundEvent,
  delay: number,
  perBeat: number,
  instrument: Instrument,
): void {
  try {
    if (event.kind === "accord") {
      playChord(instrument, event.root, chordTypeById(event.typeId), {
        delay,
        // L'accord tient sa mesure, mais on ne laisse pas traîner une ronde de
        // huit temps : au-delà, la note suivante arrive dans la boue.
        duration: Math.min(3.4, event.beats * perBeat * 1.05),
        gain: 0.85,
      });
      return;
    }
    /*
     * La ligne décide de son instrument, et donc de son timbre — c'est ce qui
     * fait entendre un arrangement plutôt qu'une seule voix démultipliée. Sans
     * instrument choisi, elle suit celui qu'on regarde.
     */
    const voice = event.instrumentId
      ? instrumentById(event.instrumentId)
      : instrument;

    playPitches([event.midi], {
      delay,
      timbre: timbreOf(voice),
      voice: voice.id,
      // Une croche à 90 est courte : sans plancher, elle ne s'entendrait pas.
      duration: Math.max(0.22, event.beats * perBeat * 0.95),
      gain: event.gain,
    });
  } catch {
    // Un type d'accord disparu ne doit pas arrêter le morceau.
  }
}

export interface CreateTransportProps {
  composition: Composition;
  transport: Transport;
  onTempo: (tempo: number) => void;
  onBar: (bar: number) => void;
  onDivision: (division: number) => void;
}

/** Les commandes : jouer, boucler, régler le tempo, la mesure, la subdivision. */
export function CreateTransport({
  composition,
  transport,
  onTempo,
  onBar,
  onDivision,
}: CreateTransportProps) {
  const empty = composition.steps.length === 0;

  return (
    <div className="create__transport">
      <button
        type="button"
        className="create__play"
        disabled={empty}
        aria-label={transport.playing ? "Arrêter" : "Jouer la grille"}
        onClick={transport.toggle}
      >
        <span aria-hidden="true">{transport.playing ? "■" : "▶"}</span>
        {transport.playing ? "Arrêter" : "Jouer"}
      </button>

      <button
        type="button"
        className="create__toggle"
        aria-pressed={transport.loop}
        onClick={() => transport.setLoop(!transport.loop)}
      >
        Boucle
      </button>

      <label className="create__tempo">
        <span className="create__tempolabel">Tempo</span>
        <input
          type="range"
          min={TEMPO_MIN}
          max={TEMPO_MAX}
          step={1}
          value={composition.tempo}
          aria-label={`Tempo, ${composition.tempo} pulsations par minute`}
          onChange={(event) => onTempo(Number(event.target.value))}
        />
        {/* Le curseur annonce déjà sa valeur : ce chiffre est là pour l'œil. */}
        <output className="create__tempovalue" aria-hidden="true">
          {composition.tempo}
        </output>
      </label>

      <div
        className="create__switch"
        role="group"
        aria-label="Temps par mesure"
      >
        {BARS.map((bar) => (
          <button
            key={bar}
            type="button"
            className="create__switchoption"
            aria-pressed={composition.bar === bar}
            onClick={() => onBar(bar)}
          >
            {bar}/4
          </button>
        ))}
      </div>

      <div
        className="create__switch"
        role="group"
        aria-label="Découpe du temps"
      >
        {DIVISIONS.map((division) => (
          <button
            key={division}
            type="button"
            className="create__switchoption"
            aria-label={DIVISION_LABELS[division]}
            aria-pressed={composition.division === division}
            onClick={() => onDivision(division)}
          >
            {division === 1 ? "♩" : division === 2 ? "♪" : "♬"}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Le glyphe ne se lit pas à voix haute : on en donne le nom. */
const DIVISION_LABELS: Record<number, string> = {
  1: "Un temps par case, la noire",
  2: "Deux cases par temps, la croche",
  4: "Quatre cases par temps, la double croche",
};
