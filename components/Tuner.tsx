"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { track } from "@/lib/analytics.ts";
import { frequency, isMuted, startTone, unlock } from "@/lib/audio.ts";
import type { Instrument } from "@/lib/instruments.ts";
import { detectPitch, median, nearestTarget } from "@/lib/pitch-detect.ts";
import { formatNote, frenchName, pitch, type Note } from "@/lib/theory.ts";

export interface TunerProps {
  instrument: Instrument;
  open: boolean;
  onClose: () => void;
}

/** Le la du diapason : la seule référence qui vaille pour un piano. */
const DIAPASON: Note = "A4";

/**
 * En deçà, on ne corrige plus rien : cinq cents, c'est le seuil au-dessous
 * duquel deux cordes ne battent plus assez pour qu'on les entende se disputer.
 */
const IN_TUNE = 5;

/** Au-delà, l'aiguille est au bout de la jauge : on ne montre plus qu'un sens. */
const GAUGE_RANGE = 50;

/**
 * Une analyse toutes les cinquante millisecondes, et non à chaque image.
 *
 * L'autocorrélation coûte environ un million de multiplications par mesure : à
 * soixante images par seconde, un téléphone y passerait le quart de son
 * processeur pour un affichage que l'œil ne suit même pas. Vingt mesures par
 * seconde suffisent largement à voir une corde monter.
 */
const INTERVAL = 50;

/** Le nombre de mesures gardées pour la médiane — un quart de seconde. */
const WINDOW = 5;

/**
 * Combien de mesures muettes d'affilée avant de vider la jauge. Une corde qui
 * décroît laisse des trous : sans cette patience, l'affichage clignoterait.
 */
const PATIENCE = 6;

/** Les cordes se comptent depuis l'aiguë, celle qui est à droite du diagramme. */
const RANKS = [
  "première",
  "deuxième",
  "troisième",
  "quatrième",
  "cinquième",
  "sixième",
];

type Micro = "off" | "asking" | "on" | "denied" | "insecure" | "unavailable";

interface Reading {
  /** Le rang de la corde visée, dans l'ordre du diagramme. */
  index: number;
  cents: number;
  hz: number;
}

/**
 * L'accordeur.
 *
 * Deux façons d'accorder, dans cet ordre. La première ne demande rien à
 * personne : on fait sonner la corde de référence, on tend la sienne, et l'on
 * s'arrête quand les battements disparaissent. C'est ainsi qu'on accorde depuis
 * toujours, et c'est ce qui doit marcher même sans micro, sans permission et
 * sans réseau.
 *
 * La seconde écoute au micro et dit de combien on est à côté. Elle est plus
 * confortable, mais elle dépend d'une autorisation qu'on peut refuser : elle ne
 * doit jamais empêcher la première de fonctionner.
 */
export function Tuner({
  instrument,
  open,
  onClose,
}: TunerProps): React.JSX.Element | null {
  const panel = useRef<HTMLDivElement>(null);

  /**
   * Un piano n'a pas de cordes dans le modèle, et ne s'accorde pas soi-même :
   * il ne reste que le la du diapason. Le reste du composant ne fait pas la
   * différence — c'est une liste de notes à faire sonner, longue de un ou de
   * six.
   */
  const keyboard = instrument.kind === "keyboard" || !instrument.strings.length;
  const notes = keyboard ? [DIAPASON] : instrument.strings;

  const [sounding, setSounding] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [micro, setMicro] = useState<Micro>("off");
  const [reading, setReading] = useState<Reading | null>(null);

  const soundingRef = useRef<number | null>(null);
  const stopTone = useRef<(() => void) | null>(null);
  const readingRef = useRef<Reading | null>(null);
  const openRef = useRef(open);

  /** Les hauteurs visées, en hertz, dans l'ordre du diagramme. */
  const targets = useRef<number[]>([]);

  const listening = useRef<{
    stream: MediaStream;
    context: AudioContext;
    frame: number;
  } | null>(null);

  const silence = useCallback(() => {
    stopTone.current?.();
    stopTone.current = null;
    soundingRef.current = null;
    setSounding(null);
  }, []);

  /**
   * Tout rendre : la boucle d'analyse, les pistes du micro, le contexte.
   *
   * Les pistes surtout — tant qu'une seule reste ouverte, le navigateur garde
   * sa pastille rouge allumée et le téléphone croit qu'on l'enregistre. C'est
   * la promesse la plus importante de cet écran.
   */
  const stopListening = useCallback(() => {
    const session = listening.current;
    listening.current = null;
    readingRef.current = null;
    setReading(null);
    setMicro((state) => (state === "on" || state === "asking" ? "off" : state));
    if (!session) return;

    cancelAnimationFrame(session.frame);
    for (const piste of session.stream.getTracks()) piste.stop();
    void session.context.close().catch(() => {
      // Déjà fermé : rien à sauver, et surtout rien à faire remonter.
    });
  }, []);

  /**
   * Un ton tenu, et un seul. On accorde une corde à la fois : deux références
   * qui sonnent ensemble, ce sont deux battements superposés, donc plus aucun
   * repère. Un second appui sur la même corde la coupe.
   *
   * Et le ton coupe l'écoute, parce qu'un micro posé à côté d'un haut-parleur
   * entend d'abord le haut-parleur : la jauge se contenterait de confirmer que
   * le téléphone est bien accordé avec lui-même.
   */
  const strike = useCallback(
    (index: number, note: Note) => {
      const again = soundingRef.current === index;
      silence();
      if (again) return;

      stopListening();
      unlock();
      stopTone.current = startTone(pitch(note));
      soundingRef.current = index;
      setSounding(index);
      // Le son coupé rend `startTone` muet : sans ce mot, l'accordeur passerait
      // pour cassé.
      setMuted(isMuted());
    },
    [silence, stopListening],
  );

  const startListening = useCallback(async () => {
    if (listening.current) return;
    silence();

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setMicro("insecure");
      track("accordeur", { micro: "non-securise" });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicro("unavailable");
      track("accordeur", { micro: "indisponible" });
      return;
    }

    setMicro("asking");

    let stream: MediaStream;
    try {
      // Les trois traitements que le navigateur applique d'office à une voix
      // sont autant de poisons pour une corde : la suppression de bruit prend
      // un son tenu pour du souffle et le rabote, et le gain automatique le
      // fait respirer. On les refuse.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (error) {
      const refused =
        error instanceof DOMException &&
        (error.name === "NotAllowedError" || error.name === "SecurityError");
      setMicro(refused ? "denied" : "unavailable");
      track("accordeur", { micro: refused ? "refuse" : "indisponible" });
      return;
    }

    // L'autorisation peut prendre plusieurs secondes : le panneau a eu le temps
    // de se refermer, et il ne faut surtout pas laisser le micro ouvert.
    if (!openRef.current) {
      for (const piste of stream.getTracks()) piste.stop();
      return;
    }

    let context: AudioContext;
    try {
      // Un contexte à part, qui n'est jamais relié à la sortie : brancher un
      // micro sur les haut-parleurs, c'est le larsen assuré.
      context = new AudioContext();
      if (context.state === "suspended") await context.resume();
    } catch {
      for (const piste of stream.getTracks()) piste.stop();
      setMicro("unavailable");
      return;
    }

    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    const recent: number[] = [];
    let quiet = 0;
    let last = 0;

    const publish = (next: Reading | null) => {
      const previous = readingRef.current;
      if (next === null) {
        if (previous === null) return;
      } else if (
        previous !== null &&
        previous.index === next.index &&
        Math.abs(previous.cents - next.cents) < 1
      ) {
        // Sous le cent, l'aiguille tremblerait sans rien dire de plus.
        return;
      }
      readingRef.current = next;
      setReading(next);
    };

    const loop = (now: number) => {
      const session = listening.current;
      if (!session) return;
      session.frame = requestAnimationFrame(loop);
      if (now - last < INTERVAL) return;
      last = now;

      analyser.getFloatTimeDomainData(samples);
      const hz = detectPitch(samples, context.sampleRate);

      if (hz === null) {
        quiet += 1;
        if (quiet >= PATIENCE) {
          recent.length = 0;
          publish(null);
        }
        return;
      }

      quiet = 0;
      recent.push(hz);
      if (recent.length > WINDOW) recent.shift();

      const steady = median(recent);
      const found =
        steady === null ? null : nearestTarget(steady, targets.current);
      publish(
        found === null || steady === null
          ? null
          : { index: found.index, cents: found.cents, hz: steady },
      );
    };

    listening.current = { stream, context, frame: requestAnimationFrame(loop) };
    setMicro("on");
    track("accordeur", { micro: "accepte" });
  }, [silence]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // La boucle d'analyse tourne hors de React : elle lit les hauteurs visées
  // dans une référence, qu'on tient à jour ici plutôt que pendant le rendu.
  useEffect(() => {
    targets.current = instrument.strings.map((note) => frequency(pitch(note)));
    // Et l'on se tait : le ton qui sonnait était celui d'une corde que
    // l'instrument n'a plus.
    silence();
  }, [instrument, silence]);

  useEffect(() => {
    if (!open) return;
    setMuted(isMuted());
    // Un refus peut avoir été levé entre-temps dans les réglages du navigateur :
    // on n'affiche pas éternellement un message qui n'est peut-être plus vrai.
    setMicro("off");
    track("accordeur", { instrument: instrument.id });
  }, [open, instrument.id]);

  // Fermé, l'accordeur se tait et rend le micro. Un accordeur oublié qui
  // continue de siffler dans le fond — ou pire, d'écouter — serait mémorable.
  useEffect(() => {
    if (!open) {
      silence();
      stopListening();
    }
  }, [open, silence, stopListening]);

  useEffect(
    () => () => {
      silence();
      stopListening();
    },
    [silence, stopListening],
  );

  // L'app passe en arrière-plan : on lâche le micro plutôt que de laisser le
  // téléphone signaler un enregistrement dont plus personne ne se souvient.
  useEffect(() => {
    if (!open) return;
    const onHide = () => {
      if (document.hidden) {
        silence();
        stopListening();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [open, silence, stopListening]);

  // Échap referme, comme n'importe quel panneau superposé.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  // La mesure vient d'une boucle qui tourne à côté de React : elle peut désigner
  // une corde que l'instrument n'a plus, si l'on en a changé entre-temps.
  const aimed = reading ? notes[reading.index] : undefined;
  const target = aimed ? split(aimed) : null;
  const verdict = !reading
    ? null
    : Math.abs(reading.cents) <= IN_TUNE
      ? "juste"
      : reading.cents < 0
        ? "trop bas"
        : "trop haut";
  const drift = reading ? Math.round(Math.abs(reading.cents)) : 0;

  return (
    <>
      <div
        className="tuner__veil"
        data-open={open || undefined}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panel}
        className="tuner"
        data-open={open || undefined}
        role="dialog"
        aria-label="Accorder l'instrument"
        aria-modal="false"
        tabIndex={-1}
        // Fermé, le panneau sort du parcours clavier et de la lecture d'écran.
        inert={!open}
      >
        <div className="tuner__head">
          <div>
            <h2 className="tuner__title">Accordeur</h2>
            <p className="tuner__instrument">
              {instrument.family}
              {instrument.family !== instrument.variant &&
                ` ${instrument.variant}`}
            </p>
          </div>
          <button
            type="button"
            className="tuner__close"
            onClick={onClose}
            aria-label="Fermer l'accordeur"
          >
            ✕
          </button>
        </div>

        {keyboard ? (
          <>
            <p className="tuner__prose">
              {instrument.kind === "wind" ? (
                <>
                  Un saxophone n’a pas de cordes à tendre : on l’accorde en
                  enfonçant ou en tirant le bec sur le liège, et il monte tout
                  seul en chauffant. Joue le la et compare — s’il est trop haut,
                  sors le bec d’un cheveu. Attention : ce la-ci est le la{" "}
                  <strong>réel</strong>, celui de tout le monde. Sur ta
                  partition d’alto, il s’écrit fa♯.
                </>
              ) : (
                <>
                  Un piano ne s’accorde pas à la main : ses deux cents cordes
                  tirent près de vingt tonnes sur le cadre, et il faut une clé,
                  du temps et une oreille exercée pour les régler. Voici tout de
                  même le la du diapason — celui sur lequel tout le reste
                  s’accorde.
                </>
              )}
            </p>
            <button
              type="button"
              className="tuner__diapason"
              aria-pressed={sounding === 0}
              aria-label="Faire sonner le la du diapason, 440 hertz"
              onClick={() => strike(0, DIAPASON)}
            >
              <span className="tuner__note" aria-hidden="true">
                A
              </span>
              <span className="tuner__hz" aria-hidden="true">
                440 Hz
              </span>
            </button>
          </>
        ) : (
          <>
            {/* Une liste sans ordre : les cordes se comptent de la droite vers
                la gauche, et une liste numérotée annoncerait l'inverse. */}
            <ul className="tuner__strings">
              {notes.map((note, index) => {
                const { name, octave } = split(note);
                const rank = notes.length - index;

                return (
                  <li key={`${note}-${index}`}>
                    <button
                      type="button"
                      className="tuner__string"
                      aria-pressed={sounding === index}
                      aria-label={`Faire sonner la corde de ${frenchName(name)}, la ${RANKS[rank - 1] ?? `${rank}e`}`}
                      data-target={reading?.index === index || undefined}
                      onClick={() => strike(index, note)}
                    >
                      <span className="tuner__rank" aria-hidden="true">
                        {rank}
                      </span>
                      <span className="tuner__note" aria-hidden="true">
                        {formatNote(name)}
                        {/*
                         * L'octave n'est pas un détail d'érudit : sur un ukulélé
                         * sol aigu, le sol de gauche sonne au-dessus du do d'à
                         * côté. Sans son chiffre, on l'accorderait une octave
                         * trop bas — et l'instrument perdrait ce qui fait son
                         * timbre.
                         */}
                        <span className="tuner__octave">{octave}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="tuner__micro">
              <button
                type="button"
                className="tuner__listen"
                aria-pressed={micro === "on"}
                disabled={micro === "asking"}
                onClick={() => {
                  if (micro === "on") stopListening();
                  else void startListening();
                }}
              >
                {micro === "on"
                  ? "Arrêter l’écoute"
                  : micro === "asking"
                    ? "Autorisation…"
                    : "Écouter au micro"}
              </button>

              {micro === "on" && (
                <>
                  <div
                    className="tuner__gauge"
                    data-verdict={verdict ?? undefined}
                    aria-hidden="true"
                  >
                    <span className="tuner__center" />
                    {reading && (
                      <span
                        className="tuner__needle"
                        style={{
                          left: `${50 + clamp(reading.cents, -GAUGE_RANGE, GAUGE_RANGE)}%`,
                        }}
                      />
                    )}
                  </div>

                  {/*
                   * La zone parlante ne contient que la corde et le verdict :
                   * ces deux-là ne changent que rarement. Le nombre de cents,
                   * lui, bouge à chaque mesure — dans une zone annoncée à voix
                   * haute, il rendrait l'écran inécoutable.
                   */}
                  <p className="tuner__readout" role="status">
                    {target && verdict ? (
                      <>
                        <span className="tuner__target">
                          {formatNote(target.name)}
                          <span className="tuner__octave">{target.octave}</span>
                        </span>
                        <span className="tuner__verdict" data-verdict={verdict}>
                          {verdict}
                        </span>
                      </>
                    ) : (
                      <span className="tuner__waiting">
                        Joue une corde, une seule.
                      </span>
                    )}
                  </p>

                  {reading && (
                    <p className="tuner__detail">
                      {drift <= 1 ? `${drift} cent` : `${drift} cents`} d’écart
                      · {hertz(reading.hz)} Hz
                    </p>
                  )}
                </>
              )}

              {micro === "denied" && (
                <p className="tuner__prose">
                  Le micro a été refusé. Il faut l’autoriser dans les réglages
                  du navigateur pour cette page — les tons de référence, eux,
                  marchent toujours.
                </p>
              )}
              {micro === "insecure" && (
                <p className="tuner__prose">
                  Le micro ne s’ouvre qu’en HTTPS (ou sur localhost) : cette
                  page est servie en clair. Les tons de référence, eux, marchent
                  toujours.
                </p>
              )}
              {micro === "unavailable" && (
                <p className="tuner__prose">
                  Ce navigateur ne donne pas accès au micro. Accorde à l’oreille
                  avec les tons ci-dessus : c’est la méthode qui ne tombe jamais
                  en panne.
                </p>
              )}
            </div>
          </>
        )}

        {muted && (
          <p className="tuner__prose" role="status">
            Le son est coupé : les tons de référence resteront muets tant qu’il
            l’est.
          </p>
        )}

        <p className="tuner__foot">
          {instrument.kind === "wind" ? (
            /* Le conseil des cordes ne vaut rien ici : un bec ne se tend pas,
               et c'est la chaleur qui fait dériver un vent, pas le temps. */
            <>
              Le ton se tient tant qu’on ne le coupe pas : joue par-dessus
              jusqu’à ce que les battements s’éteignent. Souffle d’abord
              quelques minutes — un saxophone froid sonne bas, et s’ajuster
              avant qu’il ait chauffé revient à le régler deux fois.
            </>
          ) : (
            <>
              Le ton se tient tant qu’on ne le coupe pas : tends ta corde
              jusqu’à ce que les battements s’éteignent. Monte toujours vers la
              note — une corde qu’on atteint en descendant se détend d’elle-même
              une heure plus tard.
            </>
          )}
          {!keyboard &&
            " Le ton et l’écoute ne vont pas ensemble : le micro entendrait le haut-parleur plutôt que la corde."}
        </p>
      </div>
    </>
  );
}

/** Sépare "G4" en sa note et son octave. */
function split(note: Note): { name: Note; octave: string } {
  const match = /^([A-Ga-g][#b]*)(-?\d+)$/.exec(note);
  return match
    ? { name: match[1], octave: match[2] }
    : { name: note, octave: "" };
}

/** Un hertz à la décimale près, avec la virgule française. */
function hertz(hz: number): string {
  return hz.toFixed(1).replace(".", ",");
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
