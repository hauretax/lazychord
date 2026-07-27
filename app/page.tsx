"use client";

import { useCallback, useEffect, useState } from "react";

import { ChordFinder } from "@/components/ChordFinder.tsx";
import { CircleOfFifths } from "@/components/CircleOfFifths.tsx";
import { CreateView } from "@/components/CreateView.tsx";
import { InstallButton } from "@/components/InstallButton.tsx";
import { InstrumentDrawer } from "@/components/InstrumentDrawer.tsx";
import { InstrumentView } from "@/components/InstrumentView.tsx";
import { ScaleStrip } from "@/components/ScaleStrip.tsx";
import { ScaleView } from "@/components/ScaleView.tsx";
import { SoundToggle } from "@/components/SoundToggle.tsx";
import { Tuner } from "@/components/Tuner.tsx";
import { track, trackView } from "@/lib/analytics.ts";
import { DEFAULT_INSTRUMENT, instrumentById } from "@/lib/instruments.ts";
import { CIRCLE, parentKeyOf, scaleById } from "@/lib/theory.ts";

type View = "circle" | "scale" | "instrument" | "chord" | "create";

const VIEWS: { id: View; label: string }[] = [
  { id: "circle", label: "Cercle" },
  { id: "scale", label: "Gamme" },
  { id: "instrument", label: "Instrument" },
  { id: "chord", label: "Accord" },
  // En dernier : c'est là qu'on va une fois qu'on a trouvé de quoi écrire, et
  // les quatre autres onglets sont ce qui alimente celui-ci.
  { id: "create", label: "Créer" },
];

export default function Home() {
  const [view, setView] = useState<View>("circle");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tunerOpen, setTunerOpen] = useState(false);
  const [instrumentId, setInstrumentId] = useState(DEFAULT_INSTRUMENT.id);

  /*
   * Le cœur de l'app : une seule gamme courante, que tous les onglets partagent.
   *
   * Elle tient en deux nombres — la tonalité (les sept notes, choisies sur le
   * cercle) et le mode (où l'on pose son pied dedans). Mi dorien n'est pas une
   * gamme de plus : ce sont les notes de ré majeur, centrées sur mi. Un seul
   * état, donc, et aucun onglet ne redemande jamais ce qu'un autre sait déjà.
   */
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scaleId, setScaleId] = useState("ionien");

  // Les trois crans du bas du cercle s'écrivent de deux façons (F♯ ou G♭…).
  // On retient le choix par cran, pour qu'il survive à un aller-retour.
  const [useEnharmonic, setUseEnharmonic] = useState<Record<number, boolean>>(
    {},
  );

  // L'accord cherché vit ici, et non dans la vue : « voir sur le cercle » puis
  // revenir est le trajet normal, et il ne doit rien faire oublier.
  const [chord, setChord] = useState({ root: "D", typeId: "maj7" });

  const scale = scaleById(scaleId);
  const instrument = instrumentById(instrumentId);
  const position = CIRCLE[selectedIndex];
  const flipped = Boolean(useEnharmonic[selectedIndex]);
  const spelling =
    flipped && position.enharmonic
      ? position.enharmonic
      : { major: position.major, minor: position.minor };
  const alternative = position.enharmonic
    ? flipped
      ? position.major
      : position.enharmonic.major
    : undefined;

  const toggleEnharmonic = useCallback(() => {
    setUseEnharmonic((current) => ({
      ...current,
      [selectedIndex]: !current[selectedIndex],
    }));
  }, [selectedIndex]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const closeTuner = useCallback(() => setTunerOpen(false), []);

  // Chaque vue est déclarée comme une page : l'app n'en a qu'une seule, sans
  // quoi la mesure verrait une visite et ne dirait rien de ce qu'on y fait.
  // C'est ce qui donne l'enchaînement des vues et le temps passé sur chacune.
  useEffect(() => {
    const { label } = VIEWS.find((candidate) => candidate.id === view)!;
    trackView(`/${view}`, label);
  }, [view]);

  const chooseInstrument = useCallback((id: string) => {
    setInstrumentId(id);
    track("instrument", { instrument: id });
  }, []);

  /**
   * Choisir la tonique d'un mode déplace la tonalité sur le cercle : demander
   * mi dorien, c'est demander ré majeur, centré sur mi. La roue le montre.
   */
  const chooseTonic = useCallback((index: number, key: string) => {
    setUseEnharmonic((current) => ({
      ...current,
      [index]: CIRCLE[index].enharmonic?.major === key,
    }));
    setSelectedIndex(index);
  }, []);

  return (
    <>
      <InstrumentDrawer
        open={drawerOpen}
        selected={instrument}
        onSelect={chooseInstrument}
        onClose={closeDrawer}
      />

      <Tuner instrument={instrument} open={tunerOpen} onClose={closeTuner} />

      <div className="shell">
        <header className="bar">
          <button
            type="button"
            className="bar__menu"
            onClick={() => setDrawerOpen((open) => !open)}
            aria-expanded={drawerOpen}
            aria-label="Choisir un instrument"
          >
            <span className="bar__burger" aria-hidden="true" />
            <span className="bar__instrument">
              {instrument.family}
              {/* Trois ukulélés se ressemblent : on dit lequel. */}
              {instrument.family !== instrument.variant && (
                <span className="bar__variant">{instrument.variant}</span>
              )}
            </span>
          </button>

          <div className="bar__end">
            {/* Un diapason : deux branches et un pied. Il reste utile au piano,
                qui n'a rien à accorder mais donne le la. */}
            <button
              type="button"
              className="bar__tune"
              onClick={() => setTunerOpen((open) => !open)}
              aria-expanded={tunerOpen}
              aria-haspopup="dialog"
              aria-label="Accorder l'instrument"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M7 3v6a3 3 0 0 0 6 0V3M10 12v5" />
              </svg>
            </button>

            <SoundToggle />
            <InstallButton />

            <div className="switch" role="tablist" aria-label="Vue">
              {VIEWS.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  role="tab"
                  className="switch__option"
                  aria-selected={view === candidate.id}
                  onClick={() => setView(candidate.id)}
                >
                  {candidate.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Chaque vue a sa largeur idéale, et la vue cercle se met en deux
            colonnes dès qu'il y a la place : voir `globals.css`. */}
        <main className="page" data-view={view}>
          {/* Le nom de l'app n'a pas besoin de place à l'écran, mais un lecteur
              d'écran a besoin d'un titre pour annoncer la page. */}
          <h1 className="sr-only">Harmonia — outils de composition</h1>

          {view === "circle" && (
            <>
              <p className="page__hint">
                Choisis une tonalité : la roue s’aligne dessus et les degrés se
                mettent en place.
              </p>
              <CircleOfFifths
                selectedIndex={selectedIndex}
                useEnharmonic={useEnharmonic}
                onSelect={setSelectedIndex}
              />
              <ScaleStrip
                tonic={spelling.major}
                instrument={instrument}
                scale={scale}
                enharmonic={alternative}
                onToggleEnharmonic={toggleEnharmonic}
                onOpenScale={() => setView("scale")}
              />
            </>
          )}

          {view === "scale" && (
            <ScaleView
              instrument={instrument}
              keyTonic={spelling.major}
              scale={scale}
              onChangeScale={(id) => {
                setScaleId(id);
                track("gamme", { gamme: id });
              }}
              onChangeTonic={chooseTonic}
            />
          )}

          {view === "instrument" && (
            <InstrumentView instrument={instrument} tonic={spelling.major} />
          )}

          {view === "chord" && (
            <ChordFinder
              instrument={instrument}
              root={chord.root}
              typeId={chord.typeId}
              onPick={(root, typeId) => setChord({ root, typeId })}
              /* Le pont : depuis un accord, aller travailler sa gamme. C'est ce
                 qui rend jouables les altérés et les diminués 7, jusqu'ici un
                 cul-de-sac — ils n'ont pas de degré, mais ils ont une gamme. */
              onOpenScale={(scaleRoot, id) => {
                const target = scaleById(id);
                const parent = parentKeyOf(scaleRoot, target);
                setScaleId(id);
                chooseTonic(parent.index, parent.key);
                setView("scale");
                track("gamme", { gamme: id, depuis: "accord" });
              }}
              onOpenKey={(index, keyTonic) => {
                // La tonalité trouvée peut être l'orthographe enharmonique du
                // cran (Do♯ plutôt que Ré♭) : le cercle doit s'ouvrir sur
                // celle-là, sinon l'accord qu'on vient de chercher n'y est plus.
                setUseEnharmonic((current) => ({
                  ...current,
                  [index]: CIRCLE[index].enharmonic?.major === keyTonic,
                }));
                setSelectedIndex(index);
                setView("circle");
              }}
            />
          )}

          {view === "create" && (
            <CreateView
              instrument={instrument}
              keyTonic={spelling.major}
              keyIndex={selectedIndex}
              onChangeTonic={chooseTonic}
            />
          )}
        </main>
      </div>
    </>
  );
}
