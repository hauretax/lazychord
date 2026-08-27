"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
} from "react";

import { ChordDiagram } from "@/components/ChordDiagram.tsx";
import { CreateDirections } from "@/components/CreateDirections.tsx";
import { CreateGrid, CreateRuler } from "@/components/CreateGrid.tsx";
import { CreateMelody } from "@/components/CreateMelody.tsx";
import { CreateLyrics, CreateMarks } from "@/components/CreateText.tsx";
import {
  CreateTransport,
  useTransport,
} from "@/components/CreateTransport.tsx";
import { track } from "@/lib/analytics.ts";
import { playChord, playPitches, timbreOf, unlock } from "@/lib/audio.ts";
import {
  BEAT_CHOICES,
  FIRST_ID,
  UNTITLED,
  beatOf,
  newComposition,
  newLane,
  newStep,
  noteEnd,
  putNote,
  readLibrary,
  rowPitch,
  shiftAfter,
  stepAt,
  totalBeats,
  writeLibrary,
  type Composition,
  type Lane,
  type TextKind,
} from "@/lib/composition.ts";
import { placeIn } from "@/lib/create.ts";
import { download, readBytes, readText } from "@/lib/files.ts";
import { instrumentById, type Instrument } from "@/lib/instruments.ts";
import { lanesFromMidi, parseMidi, toMidi } from "@/lib/midi.ts";
import { tabSheet } from "@/lib/tab-sheet.ts";
import { HAND_POSITIONS } from "@/lib/tablature.ts";
import {
  fileName,
  parseProjectFile,
  toProjectFile,
} from "@/lib/project-file.ts";
import {
  ROLES,
  chordTypeById,
  circleIndexOf,
  diatonicChords,
  formatNote,
  frenchName,
  type ChordSize,
  type Note,
} from "@/lib/theory.ts";

/** Les douze toniques, dans l'orthographe qu'on lit sur une grille. */
// prettier-ignore
const ROOTS: Note[] = [
  "C", "Db", "D", "Eb", "E", "F",
  "F#", "G", "Ab", "A", "Bb", "B",
];

/** Les noms qu'on propose pour une ligne neuve, dans l'ordre où on les ajoute. */
const LANE_NAMES = ["thème", "contrechant", "basse", "réponse"];

/**
 * La tonalité rouverte ne reprend la main qu'une fois par chargement de page.
 *
 * Rouvrir une composition doit remettre l'app dans sa tonalité — c'est le
 * minimum. Mais le faire à chaque fois qu'on revient sur l'onglet ramènerait de
 * force la tonalité qu'on vient tout juste de changer sur le cercle.
 */
let realigned = false;

export interface CreateViewProps {
  instrument: Instrument;
  /** La tonalité courante, partagée par tous les onglets (l'orthographe majeure). */
  keyTonic: Note;
  /** L'index du cran du cercle correspondant, de 0 à 11. */
  keyIndex: number;
  /** Changer de tonalité : déplace le cercle et tous les autres onglets avec. */
  onChangeTonic: (index: number, key: Note) => void;
}

/**
 * L'atelier : on part d'un accord, l'app dit où aller et pourquoi, on empile ce
 * qu'on choisit en une grille à temps, on pose des paroles et des lignes de
 * mélodie par-dessus, et on écoute.
 *
 * Tout ce qu'on écrit se sauve tout seul dans `localStorage`, composition par
 * composition : celui qui ferme l'onglet en pleine phrase la retrouve.
 */
export function CreateView({
  instrument,
  keyTonic,
  keyIndex,
  onChangeTonic,
}: CreateViewProps) {
  /*
   * L'état de départ est calculé de la même façon sur le serveur et au premier
   * rendu client — d'où l'identifiant fixe. `localStorage` ne se lit que dans
   * l'effet d'après : le lire pendant le rendu ferait diverger les deux et
   * l'hydratation se plaindrait.
   */
  const [items, setItems] = useState<Composition[]>(() => [
    newComposition(keyTonic, UNTITLED, FIRST_ID),
  ]);
  const [currentId, setCurrentId] = useState(FIRST_ID);
  const [loaded, setLoaded] = useState(false);

  const [selected, setSelected] = useState<number | null>(null);
  /** L'altération que pose le crayon de mélodie : -1, 0 ou +1. */
  const [pencil, setPencil] = useState(0);
  const [showMelody, setShowMelody] = useState(false);
  const [showText, setShowText] = useState(true);
  /** Ce qu'on s'apprête à détruire : rien ne se perd sans un second geste. */
  const [pending, setPending] = useState<string | null>(null);
  /** La note qu'on tient — celle dont on règle la longueur. */
  const [held, setHeld] = useState<{ lane: string; at: number } | null>(null);
  /**
   * La case où se tient la main sur le manche, pour la tablature.
   *
   * Un même son se trouve à quatre ou cinq endroits, et la feuille n'en imprime
   * qu'un : jusqu'ici toujours le plus bas, sans que rien ne le dise ni ne
   * permette d'en changer. Le réglage n'est pas dans la composition mais ici, à
   * côté du bouton qui imprime : une position de main appartient à
   * l'instrument, pas à la chanson — la même mélodie se joue au sillet à la
   * guitare et en cinquième au ukulélé.
   */
  const [hand, setHand] = useState(0);

  const composition = items.find((item) => item.id === currentId) ?? items[0];
  const transport = useTransport(composition, instrument);

  const update = useCallback(
    (change: (current: Composition) => Composition) => {
      setItems((current) =>
        current.map((item) => (item.id === currentId ? change(item) : item)),
      );
    },
    [currentId],
  );

  // Ce qui a été gardé, relu une fois montée. Une composition illisible est
  // écartée en silence par `readLibrary` : jamais de page blanche.
  useEffect(() => {
    const stored = readLibrary();
    if (stored.items.length > 0) {
      const id = stored.currentId ?? stored.items[0].id;
      setItems(stored.items);
      setCurrentId(id);
      const open = stored.items.find((item) => item.id === id);

      /*
       * Une composition qui a des lignes de mélodie les montre d'emblée.
       *
       * La bande était repliée à chaque chargement, et il fallait rouvrir
       * « Mélodie » avant de voir son propre travail — un écran qui dit « tu
       * n'as rien écrit » alors que tout est là. Le pli n'a de sens que pour
       * une grille qui n'en a pas encore : c'est le contenu qui décide, pas
       * un réglage par défaut.
       */
      if (open && open.lanes.length > 0) setShowMelody(true);

      if (open && !realigned) {
        realigned = true;
        try {
          onChangeTonic(circleIndexOf(open.key), open.key);
        } catch {
          // Une tonalité hors du cercle : on garde celle de l'app.
        }
      }
    }
    setLoaded(true);
    // Au montage seulement : c'est une restauration, pas une synchronisation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Le travail en cours se sauve à chaque geste : personne n'a à y penser.
  useEffect(() => {
    if (!loaded) return;
    writeLibrary({ items, currentId });
  }, [loaded, items, currentId]);

  // La tonalité de l'app fait loi une fois la restauration passée : changer de
  // tonalité sur le cercle relit la composition dans la nouvelle.
  useEffect(() => {
    if (!loaded || composition.key === keyTonic) return;
    update((current) => ({ ...current, key: keyTonic }));
  }, [loaded, keyTonic, composition.key, update]);

  // Le deuxième geste ne s'attend pas indéfiniment.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const ask = (token: string, act: () => void) => {
    if (pending === token) {
      setPending(null);
      act();
      return;
    }
    setPending(token);
  };

  /* --------------------------------------------------------- Les fichiers */

  // Le message dit ce qui s'est passé, y compris — et surtout — ce qui s'est
  // perdu en chemin. Un import silencieux qui écarte la moitié des notes est
  // pire qu'un import refusé.
  const [notice, setNotice] = useState<string | null>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const midiInput = useRef<HTMLInputElement>(null);

  const say = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 8000);
  };

  const saveProject = () => {
    const written = download(
      fileName(composition.name || UNTITLED, "json"),
      toProjectFile([composition]),
      "application/json",
    );
    say(
      written
        ? "Projet enregistré. Ce fichier garde tout et se recharge à l’identique."
        : "Le téléchargement a été refusé par le navigateur.",
    );
    track("creer", { geste: "projet-export" });
  };

  const openProject = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // On vide le champ tout de suite : sans ça, rouvrir deux fois le même
    // fichier ne déclencherait rien la seconde fois.
    event.target.value = "";
    if (!file) return;

    const text = await readText(file);
    const parsed = text ? parseProjectFile(text) : null;
    if (!parsed) {
      say("Ce fichier n’est pas un projet Harmonia lisible.");
      return;
    }

    // Les compositions ouvertes s'ajoutent aux siennes, elles ne les
    // remplacent pas : ouvrir un fichier ne doit jamais effacer un travail.
    setItems((current) => [...parsed.compositions, ...current]);
    setCurrentId(parsed.compositions[0].id);
    say(
      parsed.skipped > 0
        ? `${parsed.compositions.length} composition(s) ouverte(s), ${parsed.skipped} illisible(s) et laissée(s) de côté.`
        : `${parsed.compositions.length} composition(s) ouverte(s).`,
    );
    track("creer", { geste: "projet-import" });
  };

  const savePdf = () => {
    const written = download(
      fileName(composition.name || UNTITLED, "pdf"),
      tabSheet(composition, instrument, hand),
      "application/pdf",
    );
    say(
      written
        ? `Tablature ${instrument.family.toLowerCase()} enregistrée${hand > 0 ? `, main en ${hand}e case` : ""} — accords, cordes, temps et paroles.`
        : "Le téléchargement a été refusé par le navigateur.",
    );
    track("creer", { geste: "tablature" });
  };

  const saveMidi = () => {
    const written = download(
      fileName(composition.name || UNTITLED, "mid"),
      toMidi(composition, instrument),
      "audio/midi",
    );
    say(
      written
        ? "MIDI exporté. Les paroles et les degrés n’y sont pas : garde aussi le projet."
        : "Le téléchargement a été refusé par le navigateur.",
    );
    track("creer", { geste: "midi-export" });
  };

  const importMidi = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const bytes = await readBytes(file);
    const parsed = bytes ? parseMidi(bytes) : null;
    if (!parsed) {
      say("Ce fichier MIDI n’a pas pu être lu.");
      return;
    }

    const read = lanesFromMidi(parsed, composition.key, composition.division);
    if (read.lanes.length === 0) {
      say("Aucune note à importer dans ce fichier.");
      return;
    }

    update((current) => ({
      ...current,
      tempo: read.tempo,
      lanes: [...current.lanes, ...read.lanes],
    }));
    setShowMelody(true);

    // On dit ce qu'on a abîmé. La grille est en degrés d'une gamme, à une note
    // par case : une mélodie venue d'ailleurs n'y rentre pas sans y laisser
    // quelque chose, et l'utilisateur doit savoir quoi avant de bâtir dessus.
    const losses = [
      read.approximated > 0 ? `${read.approximated} approchée(s)` : null,
      read.dropped > 0 ? `${read.dropped} écartée(s)` : null,
    ].filter(Boolean);

    say(
      `${read.lanes.length} ligne(s) importée(s) à ${read.tempo} bpm` +
        (losses.length > 0 ? ` — ${losses.join(", ")}.` : "."),
    );
    track("creer", { geste: "midi-import" });
  };

  const steps = composition.steps;
  const empty = steps.length === 0;
  const at = selected !== null && selected < steps.length ? selected : null;
  const step = at === null ? steps[steps.length - 1] : steps[at];
  const cursor = at === null ? steps.length - 1 : at;

  const type = step ? safeType(step.typeId) : null;
  const place =
    step && type ? placeIn(keyTonic, { root: step.root, type }) : null;

  const position = transport.position;
  const playingBeat = position === null ? null : Math.floor(position);
  const playingCell =
    position === null ? null : Math.floor(position * composition.division);
  const playingIndex =
    playingBeat === null ? null : (stepAt(steps, playingBeat)?.index ?? null);

  /* ------------------------------------------------------------- Les accords */

  const addChord = (root: Note, typeId: string, move: string) => {
    // Le premier geste de l'utilisateur est la seule occasion où un navigateur
    // mobile accepte de réveiller le son.
    unlock();
    let chordType;
    try {
      chordType = chordTypeById(typeId);
    } catch {
      return;
    }
    playChord(instrument, root, chordType, {});

    const index = cursor < 0 ? 0 : cursor + 1;
    const fresh = newStep(root, typeId, composition.bar);
    update((current) => {
      const shifted = shiftAfter(
        current,
        beatOf(current.steps, index),
        fresh.beats,
      );
      return {
        ...shifted,
        steps: [
          ...current.steps.slice(0, index),
          fresh,
          ...current.steps.slice(index),
        ],
      };
    });
    setSelected(index);
    track("creer", { geste: "accord", mouvement: move });
  };

  const removeStep = (index: number) => {
    update((current) => {
      const gone = current.steps[index];
      if (!gone) return current;
      const shifted = shiftAfter(
        current,
        beatOf(current.steps, index),
        -gone.beats,
      );
      return {
        ...shifted,
        steps: current.steps.filter((_, rank) => rank !== index),
      };
    });
    setSelected(index > 0 ? index - 1 : null);
  };

  const setBeats = (index: number, beats: number) => {
    update((current) => {
      const target = current.steps[index];
      if (!target) return current;
      // Ce qui suit se pousse ou se ramasse : sans ça, les paroles glisseraient
      // sous d'autres accords à chaque changement de durée.
      const shifted = shiftAfter(
        current,
        beatOf(current.steps, index) + target.beats,
        beats - target.beats,
      );
      return {
        ...shifted,
        steps: current.steps.map((candidate, rank) =>
          rank === index ? { ...candidate, beats } : candidate,
        ),
      };
    });
  };

  const moveStep = (index: number, by: number) => {
    const to = index + by;
    if (to < 0 || to >= steps.length) return;
    update((current) => {
      const next = [...current.steps];
      [next[index], next[to]] = [next[to], next[index]];
      return { ...current, steps: next };
    });
    setSelected(to);
  };

  /* -------------------------------------------------------------- La mélodie */

  const addLane = () => {
    const lane = newLane(
      LANE_NAMES[composition.lanes.length % LANE_NAMES.length],
      composition.lanes.length === 0 ? 0 : -1,
    );
    update((current) => ({ ...current, lanes: [...current.lanes, lane] }));
    setShowMelody(true);
    track("creer", { geste: "ligne" });
  };

  const changeLane = (lane: Lane) => {
    update((current) => ({
      ...current,
      lanes: current.lanes.map((candidate) =>
        candidate.id === lane.id ? lane : candidate,
      ),
    }));
  };

  const removeLane = (id: string) => {
    update((current) => ({
      ...current,
      lanes: current.lanes.filter((lane) => lane.id !== id),
    }));
  };

  const placeNote = (lane: Lane, cell: number, row: number) => {
    unlock();

    /*
     * La case appartient peut-être à une note tenue commencée avant elle : on
     * cherche donc celle qui *couvre* la case, et pas seulement celle qui y
     * commence. Sans ça, toucher le milieu d'une blanche y écrirait une
     * seconde note par-dessus.
     */
    const already = lane.notes.find(
      (note) => note.at <= cell && noteEnd(note) >= cell,
    );
    const same = already?.row === row && already.shift === pencil;

    /*
     * Trois gestes sur la même case, et l'ordre compte.
     *
     * Toucher une note qu'on ne tient pas la **choisit** — c'est ce qui donne
     * accès à sa longueur. La toucher une seconde fois l'**efface**. C'est le
     * « rien ne se perd sans un second geste » déjà en vigueur pour les
     * suppressions ailleurs dans l'app, et ça évite d'inventer un mode.
     */
    if (already && same) {
      if (held?.lane === lane.id && held.at === already.at) {
        setHeld(null);
        changeLane({
          ...lane,
          notes: lane.notes.filter((note) => note.at !== already.at),
        });
        return;
      }
      setHeld({ lane: lane.id, at: already.at });
      return;
    }

    {
      /*
       * L'aperçu sonne sur l'instrument de la ligne, comme la lecture.
       *
       * Il l'ignorait, et retombait donc sur la corde pincée par défaut : on
       * posait une note sur une ligne de saxophone et on entendait un ukulélé.
       * Deux chemins menaient au son — celui-ci et le transport — et un seul
       * savait de quel instrument il s'agissait. C'est le pire des deux cas :
       * le réglage marchait vraiment, mais le geste par lequel on le vérifie
       * disait le contraire.
       */
      const voice = lane.instrumentId
        ? instrumentById(lane.instrumentId)
        : instrument;

      playPitches([rowPitch(composition.key, row, pencil, lane.octave)], {
        duration: 0.6,
        gain: Math.max(0.3, lane.gain),
        timbre: timbreOf(voice),
        voice: voice.id,
      });
    }

    // La note neuve garde la longueur de celle qu'elle remplace : changer de
    // degré sur une blanche ne doit pas la ramener à une croche.
    const fresh = {
      at: cell,
      row,
      shift: pencil,
      length: already?.at === cell ? Math.max(1, already.length) : 1,
    };

    setHeld({ lane: lane.id, at: cell });
    changeLane({ ...lane, notes: putNote(lane.notes, fresh) });
  };

  /** Donner une longueur à la note tenue. */
  const setNoteLength = (lane: Lane, at: number, length: number) => {
    const note = lane.notes.find((candidate) => candidate.at === at);
    if (!note) return;
    changeLane({
      ...lane,
      notes: putNote(lane.notes, { ...note, length: Math.max(1, length) }),
    });
  };

  /* ---------------------------------------------------------------- Le texte */

  const setText = (beat: number, kind: TextKind, value: string) => {
    update((current) => {
      const others = current.texts.filter(
        (entry) => !(entry.at === beat && entry.kind === kind),
      );
      return {
        ...current,
        texts: value.trim()
          ? [...others, { at: beat, kind, text: value }]
          : others,
      };
    });
  };

  /* --------------------------------------------------------- Les compositions */

  const openComposition = (id: string) => {
    transport.stop();
    setCurrentId(id);
    setSelected(null);
    const target = items.find((item) => item.id === id);
    if (target) {
      // Même règle qu'au chargement : une composition qui a des lignes les
      // montre. En ouvrir une et ne pas voir sa mélodie serait déroutant.
      if (target.lanes.length > 0) setShowMelody(true);
      try {
        onChangeTonic(circleIndexOf(target.key), target.key);
      } catch {
        // Tonalité hors du cercle : on laisse l'app où elle est.
      }
    }
  };

  const createComposition = () => {
    const fresh = newComposition(keyTonic);
    setItems((current) => [...current, fresh]);
    setCurrentId(fresh.id);
    setSelected(null);
    track("creer", { geste: "nouvelle" });
  };

  const deleteComposition = (id: string) => {
    setItems((current) => {
      const rest = current.filter((item) => item.id !== id);
      // On ne reste jamais sans rien : la dernière supprimée en laisse une vide.
      return rest.length > 0 ? rest : [newComposition(keyTonic)];
    });
    setSelected(null);
    track("creer", { geste: "supprimer" });
  };

  useEffect(() => {
    // Supprimer la composition ouverte doit en ouvrir une autre, pas laisser un
    // identifiant qui ne pointe plus sur rien.
    if (items.some((item) => item.id === currentId)) return;
    setCurrentId(items[0].id);
  }, [items, currentId]);

  /* ----------------------------------------------------------------- Le rendu */

  const sheet = {
    "--division": composition.division,
    "--beat": beatWidth(composition.division),
  } as CSSProperties;

  return (
    <div className="create">
      <header className="create__head">
        <input
          type="text"
          className="create__name"
          value={composition.name}
          aria-label="Nom de la composition"
          placeholder={UNTITLED}
          autoComplete="off"
          onChange={(event) =>
            update((current) => ({ ...current, name: event.target.value }))
          }
        />
        <p className="create__hint">
          Pose un accord : je te dis où aller, et ce que ça fait. Ajoute les
          temps, les paroles, une ligne de mélodie — puis écoute.
        </p>
      </header>

      <section className="create__key">
        <h3 className="create__label">Tonalité</h3>
        <div className="chips" role="group" aria-label="Tonalité">
          {ROOTS.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className="chip"
              aria-pressed={circleIndexOf(candidate) === keyIndex}
              onClick={() => onChangeTonic(circleIndexOf(candidate), candidate)}
            >
              {formatNote(candidate)}
            </button>
          ))}
        </div>

        <div className="create__keyline">
          <span className="create__keyname">{formatNote(keyTonic)} majeur</span>
          {/* La taille ne convertit pas ce qui est écrit : elle décide de ce
              qu'on propose. Une grille peut mêler triades et septièmes. */}
          <div
            className="switch switch--small"
            role="tablist"
            aria-label="Taille des accords proposés"
          >
            {([3, 4] as ChordSize[]).map((size) => (
              <button
                key={size}
                type="button"
                role="tab"
                className="switch__option"
                aria-selected={composition.size === size}
                onClick={() => update((current) => ({ ...current, size }))}
              >
                {size === 3 ? (
                  "Triades"
                ) : (
                  <>
                    7<sup>es</sup>
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="create__sheetblock">
        <CreateTransport
          composition={composition}
          transport={transport}
          onTempo={(tempo) => update((current) => ({ ...current, tempo }))}
          onBar={(bar) => update((current) => ({ ...current, bar }))}
          onDivision={(division) =>
            update((current) => ({ ...current, division }))
          }
        />

        {empty ? (
          <p className="create__empty">
            La grille est vide. Choisis un accord de départ ci-dessous — les
            sept de la tonalité sont là.
          </p>
        ) : (
          <>
            <div className="create__layers">
              <button
                type="button"
                className="create__toggle"
                aria-pressed={showText}
                onClick={() => setShowText(!showText)}
              >
                Paroles
              </button>
              <button
                type="button"
                className="create__toggle"
                aria-pressed={showMelody}
                onClick={() => setShowMelody(!showMelody)}
              >
                Mélodie
              </button>
              {showMelody && (
                <>
                  <button
                    type="button"
                    className="create__toggle"
                    onClick={addLane}
                  >
                    + ligne
                  </button>
                  <div
                    className="create__switch"
                    role="group"
                    aria-label="Altération du crayon"
                  >
                    {[-1, 0, 1].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="create__switchoption"
                        aria-label={PENCILS[value]}
                        aria-pressed={pencil === value}
                        onClick={() => setPencil(value)}
                      >
                        {value === 0 ? "♮" : value > 0 ? "♯" : "♭"}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <button
                type="button"
                className="create__remove create__remove--end"
                onClick={() =>
                  ask("vider", () => {
                    transport.stop();
                    update((current) => ({
                      ...current,
                      steps: [],
                      texts: [],
                      lanes: current.lanes.map((lane) => ({
                        ...lane,
                        notes: [],
                      })),
                    }));
                    setSelected(null);
                    track("creer", { geste: "vider" });
                  })
                }
              >
                {pending === "vider" ? "Confirmer ?" : "Vider"}
              </button>
            </div>

            <div className="create__scroll">
              <div className="create__sheet" style={sheet}>
                <CreateRuler composition={composition} />
                {showText && (
                  <CreateMarks
                    composition={composition}
                    playingBeat={playingBeat}
                    onChange={setText}
                  />
                )}
                <CreateGrid
                  composition={composition}
                  selected={at}
                  playingIndex={playingIndex}
                  onSelect={(index) =>
                    setSelected((current) => (current === index ? null : index))
                  }
                />
                {showMelody &&
                  composition.lanes.map((lane) => (
                    <CreateMelody
                      key={lane.id}
                      composition={composition}
                      lane={lane}
                      // La ligne peut avoir son propre instrument : c'est celui
                      // dont on montre le manche, pas celui de l'app.
                      instrument={
                        lane.instrumentId
                          ? instrumentById(lane.instrumentId)
                          : instrument
                      }
                      hand={hand}
                      pencil={pencil}
                      playingCell={playingCell}
                      onLane={changeLane}
                      onRemove={() =>
                        ask(`ligne-${lane.id}`, () => removeLane(lane.id))
                      }
                      onPlace={(cell, row) => placeNote(lane, cell, row)}
                      picked={held?.lane === lane.id ? held.at : null}
                      onLength={(at, length) => setNoteLength(lane, at, length)}
                    />
                  ))}
                {showText && (
                  <CreateLyrics
                    composition={composition}
                    playingBeat={playingBeat}
                    onChange={setText}
                  />
                )}
                {playingCell !== null && (
                  <span
                    className="create__playhead"
                    style={{ "--head": playingCell } as CSSProperties}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>

            {showMelody && composition.lanes.length === 0 && (
              <p className="create__empty">
                Aucune ligne de mélodie. « + ligne » en ouvre une : ses lignes
                sont les degrés de la gamme, ses colonnes les temps de la
                grille.
              </p>
            )}
          </>
        )}
      </section>

      {step && type && place && (
        <section className="create__panel">
          <header className="create__panelhead">
            <h3 className="create__panelname">
              {formatNote(step.root)}
              {type.suffix}
            </h3>
            <span
              className="create__panelfigure"
              data-role={place.role}
              data-outside={!place.diatonic || undefined}
            >
              {place.figure || "sans degré"}
            </span>
            <button
              type="button"
              className="create__toggle"
              aria-label={`Écouter ${frenchName(step.root)} ${type.label.toLowerCase()}`}
              onClick={() => {
                unlock();
                playChord(instrument, step.root, type, {});
              }}
            >
              Écouter
            </button>
          </header>

          <p className="create__panelwhat">
            {place.role && <strong>{ROLES[place.role].label} — </strong>}
            {place.what}
          </p>

          <div className="create__panelbody">
            <div className="create__paneldiagram">
              <ChordDiagram
                instrument={instrument}
                root={step.root}
                type={type}
                label={`${frenchName(step.root)} ${type.label.toLowerCase()}`}
              />
            </div>

            <div className="create__paneltools">
              <div className="create__toolrow">
                <span className="create__toollabel">Durée</span>
                <div
                  className="create__switch"
                  role="group"
                  aria-label="Durée en temps"
                >
                  {BEAT_CHOICES.map((beats) => (
                    <button
                      key={beats}
                      type="button"
                      className="create__switchoption"
                      aria-label={`${beats} temps`}
                      aria-pressed={step.beats === beats}
                      onClick={() => setBeats(cursor, beats)}
                    >
                      {beats}
                    </button>
                  ))}
                </div>
              </div>

              <div className="create__toolrow">
                <span className="create__toollabel">Place</span>
                <button
                  type="button"
                  className="create__toggle"
                  aria-label="Déplacer vers la gauche"
                  disabled={cursor <= 0}
                  onClick={() => moveStep(cursor, -1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="create__toggle"
                  aria-label="Déplacer vers la droite"
                  disabled={cursor >= steps.length - 1}
                  onClick={() => moveStep(cursor, 1)}
                >
                  →
                </button>
                <button
                  type="button"
                  className="create__remove create__remove--end"
                  onClick={() => removeStep(cursor)}
                >
                  Retirer
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {!empty && step && type && (
        <section className="create__next">
          <h3 className="create__label">
            Où aller après {formatNote(step.root)}
            {type.suffix}
          </h3>
          <CreateDirections
            tonic={keyTonic}
            from={{ root: step.root, type }}
            size={composition.size}
            onChoose={(direction) =>
              addChord(direction.root, direction.type.id, direction.move)
            }
          />
        </section>
      )}

      <section className="create__start">
        <h3 className="create__label">
          {empty ? "Par où commencer" : "Les sept accords de la tonalité"}
        </h3>
        <ol className="strip__row strip__row--chords">
          {diatonicChords(keyTonic, composition.size).map((chord) => (
            <li key={chord.roman}>
              <button
                type="button"
                className="chord"
                data-type={chord.type.id}
                aria-label={`Ajouter ${frenchName(chord.root)} ${chord.type.label.toLowerCase()}, degré ${chord.roman}`}
                onClick={() => addChord(chord.root, chord.type.id, "degre")}
              >
                <span className="chord__symbol">{chord.symbol}</span>
                <span className="chord__roman">{chord.roman}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <details className="create__library">
        <summary className="create__librarysummary">
          Mes compositions ({items.length})
        </summary>
        <ul className="create__list">
          {items.map((item) => (
            <li key={item.id} className="create__listrow">
              <button
                type="button"
                className="create__open"
                aria-pressed={item.id === currentId}
                onClick={() => openComposition(item.id)}
              >
                <span className="create__openname">
                  {item.name || UNTITLED}
                </span>
                <span className="create__opendetail">
                  {formatNote(item.key)} majeur ·{" "}
                  {item.steps.length === 0
                    ? "vide"
                    : `${totalBeats(item.steps)} temps`}
                </span>
              </button>
              <button
                type="button"
                className="create__remove"
                aria-label={`Supprimer ${item.name || UNTITLED}`}
                onClick={() =>
                  ask(`compo-${item.id}`, () => deleteComposition(item.id))
                }
              >
                {pending === `compo-${item.id}` ? "Confirmer ?" : "Supprimer"}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="create__toggle"
          onClick={createComposition}
        >
          Nouvelle composition
        </button>

        {/*
          Sortir du navigateur. Le fichier de projet est la vraie sauvegarde —
          il garde tout et se recharge à l'identique ; le MIDI est un
          passeport pour aller ailleurs, et il perd la moitié en route. Les
          deux sont là, et l'app dit lequel fait quoi plutôt que de laisser
          l'utilisateur le découvrir en perdant ses paroles.
        */}
        <div className="create__files">
          <h4 className="create__filestitle">Garder hors du navigateur</h4>
          <p className="create__fileshint">
            Le fichier de projet garde tout — paroles, degrés, instruments — et
            se recharge à l’identique. La tablature est un PDF à poser sur un
            pupitre : les accords, les cases corde par corde, les temps et les
            paroles. Une même note se joue à plusieurs endroits du manche — «
            Position » dit à partir d’où la chercher. Le MIDI s’ouvre dans
            n’importe quel logiciel de musique, mais n’emporte que les notes.
          </p>

          <div className="create__filerow">
            <button
              type="button"
              className="create__toggle"
              onClick={saveProject}
            >
              Enregistrer le projet
            </button>
            <button
              type="button"
              className="create__toggle"
              onClick={() => projectInput.current?.click()}
            >
              Ouvrir un projet
            </button>
            <button
              type="button"
              className="create__toggle"
              onClick={savePdf}
              disabled={composition.steps.length === 0}
            >
              Tablature à imprimer
            </button>

            {/* Où la feuille pose la main. Ça n'a de sens que sur un manche :
                un piano ni un saxophone n'ont de case à choisir. */}
            {instrument.kind === "fretted" && (
              <label className="create__lanefield">
                <span className="sr-only">
                  Position de la main sur le manche
                </span>
                <select
                  className="create__select"
                  value={hand}
                  onChange={(event) => setHand(Number(event.target.value))}
                >
                  {HAND_POSITIONS.map((fret) => (
                    <option key={fret} value={fret}>
                      {fret === 0
                        ? "Position : au sillet"
                        : `Position : ${fret}e case`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="create__toggle"
              onClick={saveMidi}
              disabled={composition.steps.length === 0}
            >
              Exporter en MIDI
            </button>
            <button
              type="button"
              className="create__toggle"
              onClick={() => midiInput.current?.click()}
            >
              Importer un MIDI
            </button>
          </div>

          {notice && (
            <p className="create__notice" role="status">
              {notice}
            </p>
          )}

          {/* Les champs de fichier sont laids et intraduisibles : on les cache
              et on les déclenche depuis de vrais boutons. Ils restent des
              champs, donc atteignables au clavier par les boutons ci-dessus. */}
          <input
            ref={projectInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-hidden="true"
            tabIndex={-1}
            onChange={openProject}
          />
          <input
            ref={midiInput}
            type="file"
            accept="audio/midi,.mid,.midi"
            className="sr-only"
            aria-hidden="true"
            tabIndex={-1}
            onChange={importMidi}
          />
        </div>
      </details>
    </div>
  );
}

/** Une case doit rester touchable au pouce, même divisée en quatre. */
function beatWidth(division: number): string {
  return division >= 4 ? "6.4rem" : division >= 2 ? "3.8rem" : "3.2rem";
}

const PENCILS: Record<number, string> = {
  [-1]: "Crayon bémol : la note descend d'un demi-ton",
  0: "Crayon naturel : la note de la gamme",
  1: "Crayon dièse : la note monte d'un demi-ton",
};

/** Un type d'accord disparu ne doit pas faire tomber la vue entière. */
function safeType(id: string) {
  try {
    return chordTypeById(id);
  } catch {
    return chordTypeById("major");
  }
}
