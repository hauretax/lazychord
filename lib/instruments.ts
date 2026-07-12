import type { Note } from "./theory.ts";

export interface Instrument {
  id: string;
  name: string;
  /** Ce qui distingue deux instruments qui portent le même nom. */
  detail: string;
  /**
   * Les cordes dans l'ordre où on les voit sur un diagramme, de gauche à
   * droite. Attention : ce n'est pas l'ordre des hauteurs — le ukulélé « sol
   * aigu » a sa corde la plus aiguë tout à gauche.
   */
  strings: Note[];
  /**
   * Le jeu de doigtés à consulter. Les deux ukulélés le partagent : seule la
   * hauteur de la corde de sol change, les doigts se posent au même endroit.
   */
  shapes: "ukulele" | "guitar";
}

export const INSTRUMENTS: Instrument[] = [
  {
    id: "ukulele",
    name: "Ukulélé",
    detail: "sol aigu",
    // L'accordage « rentrant » : le sol de la 4e corde sonne plus haut que le
    // do d'à côté, d'où le timbre si reconnaissable de l'instrument.
    strings: ["G4", "C4", "E4", "A4"],
    shapes: "ukulele",
  },
  {
    id: "ukulele-low-g",
    name: "Ukulélé",
    detail: "sol grave",
    strings: ["G3", "C4", "E4", "A4"],
    shapes: "ukulele",
  },
  {
    id: "guitar",
    name: "Guitare",
    detail: "mi la ré sol si mi",
    strings: ["E2", "A2", "D3", "G3", "B3", "E4"],
    shapes: "guitar",
  },
];

export const DEFAULT_INSTRUMENT = INSTRUMENTS[0];

export function instrumentById(id: string): Instrument {
  return (
    INSTRUMENTS.find((candidate) => candidate.id === id) ?? DEFAULT_INSTRUMENT
  );
}
