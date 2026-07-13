"use client";

import { useEffect, useRef, useState } from "react";

import { FAMILIES, type Instrument } from "@/lib/instruments.ts";

export interface InstrumentDrawerProps {
  open: boolean;
  selected: Instrument;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/**
 * Le tiroir de gauche : le choix de l'instrument.
 *
 * Deux niveaux — la famille, puis l'accordage. Un ukulélé sol aigu et un
 * baryton ne se jouent pas pareil, mais on ne les cherche pas séparément : on
 * cherche « ukulélé », puis on précise.
 *
 * Il glisse par-dessus la page sur petit écran, et se pousse à côté d'elle dès
 * qu'il y a la place (voir `globals.css`).
 */
export function InstrumentDrawer({
  open,
  selected,
  onSelect,
  onClose,
}: InstrumentDrawerProps) {
  const panel = useRef<HTMLDivElement>(null);

  // La famille de l'instrument choisi est dépliée d'office : on veut voir où
  // l'on se trouve en ouvrant le tiroir.
  const [expanded, setExpanded] = useState<string | null>(selected.family);

  useEffect(() => setExpanded(selected.family), [selected.family]);

  // Échap referme, comme n'importe quel panneau superposé.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // À l'ouverture, le focus entre dans le tiroir : au clavier, on ne se retrouve
  // pas à parcourir une page cachée derrière le voile.
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  return (
    <>
      <div
        className="drawer__veil"
        data-open={open || undefined}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panel}
        className="drawer"
        data-open={open || undefined}
        role="dialog"
        aria-label="Choisir un instrument"
        aria-modal="false"
        tabIndex={-1}
        // Fermé, le tiroir sort du parcours clavier et de la lecture d'écran.
        inert={!open}
      >
        <div className="drawer__head">
          <h2 className="drawer__title">Instrument</h2>
          <button
            type="button"
            className="drawer__close"
            onClick={onClose}
            aria-label="Fermer le menu"
          >
            ✕
          </button>
        </div>

        <ul className="drawer__families">
          {FAMILIES.map((family) => {
            const isOpen = expanded === family.name;
            const holdsSelection = family.name === selected.family;

            return (
              <li key={family.name}>
                <button
                  type="button"
                  className="drawer__family"
                  aria-expanded={isOpen}
                  data-current={holdsSelection || undefined}
                  onClick={() => setExpanded(isOpen ? null : family.name)}
                >
                  <span className="drawer__chevron" aria-hidden="true">
                    ▸
                  </span>
                  <span className="drawer__name">{family.name}</span>
                  {holdsSelection && !isOpen && (
                    <span className="drawer__current">{selected.variant}</span>
                  )}
                </button>

                {isOpen && (
                  <ul className="drawer__variants">
                    {family.instruments.map((instrument) => (
                      <li key={instrument.id}>
                        <button
                          type="button"
                          className="drawer__item"
                          aria-pressed={instrument.id === selected.id}
                          onClick={() => {
                            onSelect(instrument.id);
                            onClose();
                          }}
                        >
                          <span className="drawer__variant">
                            {instrument.variant}
                          </span>
                          <span className="drawer__detail">
                            {instrument.detail}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>

        <p className="drawer__note">
          Doigtés issus de{" "}
          <a href="https://github.com/tombatossals/chords-db">chords-db</a>,
          vérifiés note à note. Le baryton et le guitalélé empruntent ceux de leur
          aîné, transposés — ce sont les mêmes doigts. Le piano ne consulte rien :
          un accord y est fait de ses notes.
        </p>
      </div>
    </>
  );
}
