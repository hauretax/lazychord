"use client";

import { useEffect, useRef } from "react";

import { INSTRUMENTS, type Instrument } from "@/lib/instruments.ts";

export interface InstrumentDrawerProps {
  open: boolean;
  selected: Instrument;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/**
 * Le tiroir de gauche : le choix de l'instrument.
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

        <ul className="drawer__list">
          {INSTRUMENTS.map((instrument) => (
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
                <span className="drawer__name">{instrument.name}</span>
                <span className="drawer__detail">{instrument.detail}</span>
              </button>
            </li>
          ))}
        </ul>

        <p className="drawer__note">
          Les doigtés viennent de{" "}
          <a href="https://github.com/tombatossals/chords-db">chords-db</a>.
        </p>
      </div>
    </>
  );
}
