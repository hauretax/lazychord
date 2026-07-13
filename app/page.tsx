"use client";

import { useCallback, useEffect, useState } from "react";

import { ChordFinder } from "@/components/ChordFinder.tsx";
import { CircleOfFifths } from "@/components/CircleOfFifths.tsx";
import { InstallButton } from "@/components/InstallButton.tsx";
import { InstrumentDrawer } from "@/components/InstrumentDrawer.tsx";
import { InstrumentView } from "@/components/InstrumentView.tsx";
import { ScaleStrip } from "@/components/ScaleStrip.tsx";
import { track, trackView } from "@/lib/analytics.ts";
import { DEFAULT_INSTRUMENT, instrumentById } from "@/lib/instruments.ts";
import { CIRCLE } from "@/lib/theory.ts";

type View = "circle" | "instrument" | "chord";

const VIEWS: { id: View; label: string }[] = [
  { id: "circle", label: "Cercle" },
  { id: "instrument", label: "Instrument" },
  { id: "chord", label: "Accord" },
];

export default function Home() {
  const [view, setView] = useState<View>("circle");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [instrumentId, setInstrumentId] = useState(DEFAULT_INSTRUMENT.id);

  const [selectedIndex, setSelectedIndex] = useState(0);
  // Les trois crans du bas du cercle s'écrivent de deux façons (F♯ ou G♭…).
  // On retient le choix par cran, pour qu'il survive à un aller-retour.
  const [useEnharmonic, setUseEnharmonic] = useState<Record<number, boolean>>({});

  // L'accord cherché vit ici, et non dans la vue : « voir sur le cercle » puis
  // revenir est le trajet normal, et il ne doit rien faire oublier.
  const [chord, setChord] = useState({ root: "D", typeId: "maj7" });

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

  return (
    <>
      <InstrumentDrawer
        open={drawerOpen}
        selected={instrument}
        onSelect={chooseInstrument}
        onClose={closeDrawer}
      />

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
                enharmonic={alternative}
                onToggleEnharmonic={toggleEnharmonic}
              />
            </>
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
        </main>
      </div>
    </>
  );
}
