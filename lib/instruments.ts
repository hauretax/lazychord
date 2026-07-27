import { ALTO_TRANSPOSE } from "./saxophone.ts";
import type { Note } from "./theory.ts";

export interface Instrument {
  id: string;
  /** Le nom de famille, celui du sous-menu : « Ukulélé », « Guitare ». */
  family: string;
  /** Ce qui distingue les membres d'une famille : « sol aigu », « baryton ». */
  variant: string;
  /** L'accordage, en clair. */
  detail: string;
  /**
   * Le clavier ne se dessine pas comme un manche : ses accords se déduisent
   * entièrement de la théorie, sans aucune grille de doigtés. Un vent, lui, ne
   * joue pas d'accord du tout — il l'arpège, note après note.
   */
  kind: "fretted" | "keyboard" | "wind";
  /**
   * Les cordes dans l'ordre où on les voit sur un diagramme, de gauche à
   * droite. Attention : ce n'est pas l'ordre des hauteurs — le ukulélé « sol
   * aigu » a sa corde la plus aiguë tout à gauche.
   */
  strings: Note[];
  /** Le jeu de doigtés à consulter. */
  shapes?: "ukulele" | "guitar";
  /**
   * Le décalage à appliquer à la fondamentale pour retrouver le doigté.
   *
   * Certains instruments sont des transpositions exactes d'un autre, corde par
   * corde. Le ukulélé baryton (ré sol si mi) sonne exactement cinq demi-tons
   * sous le ukulélé sol grave : un doigté de ukulélé y donne donc le même
   * accord une quarte plus bas. Pour y jouer un Do, on cherche le doigté du Fa.
   *
   * Ce ne sont pas des approximations : ce sont de vrais doigtés, lus dans la
   * bonne case du tableau.
   */
  shapeOffset?: number;
  /**
   * Ce qu'il faut ajouter à une hauteur réelle pour obtenir la hauteur écrite.
   *
   * À ne pas confondre avec `shapeOffset`, qui va chercher un doigté dans une
   * autre case du tableau sans rien changer à ce qu'on lit. Ici c'est la
   * lecture même qui change : un alto joue « si majeur » pour faire sonner un
   * ré majeur. L'écran doit le dire, sans quoi il ment au saxophoniste.
   */
  transpose?: number;
}

export const INSTRUMENTS: Instrument[] = [
  {
    id: "ukulele",
    family: "Ukulélé",
    variant: "sol aigu",
    detail: "sol do mi la — le sol sonne au-dessus du do",
    kind: "fretted",
    // L'accordage « rentrant » : le sol de la 4e corde sonne plus haut que le
    // do d'à côté, d'où le timbre si reconnaissable de l'instrument.
    strings: ["G4", "C4", "E4", "A4"],
    shapes: "ukulele",
  },
  {
    id: "ukulele-low-g",
    family: "Ukulélé",
    variant: "sol grave",
    detail: "sol do mi la — le sol sonne sous le do",
    kind: "fretted",
    strings: ["G3", "C4", "E4", "A4"],
    shapes: "ukulele",
  },
  {
    id: "ukulele-baritone",
    family: "Ukulélé",
    variant: "baryton",
    detail: "ré sol si mi — une quarte sous le ukulélé",
    kind: "fretted",
    strings: ["D3", "G3", "B3", "E4"],
    shapes: "ukulele",
    shapeOffset: 5,
  },
  {
    id: "guitar",
    family: "Guitare",
    variant: "standard",
    detail: "mi la ré sol si mi",
    kind: "fretted",
    strings: ["E2", "A2", "D3", "G3", "B3", "E4"],
    shapes: "guitar",
  },
  {
    id: "guitalele",
    family: "Guitare",
    variant: "guitalélé",
    detail: "la ré sol do mi la — une quarte au-dessus de la guitare",
    kind: "fretted",
    strings: ["A2", "D3", "G3", "C4", "E4", "A4"],
    shapes: "guitar",
    // Ses cordes sonnent cinq demi-tons plus haut : pour y jouer un Do, on
    // cherche le doigté du Sol, cinq demi-tons plus bas.
    shapeOffset: -5,
  },
  {
    id: "piano",
    family: "Piano",
    variant: "clavier",
    detail: "les notes de l'accord, sur deux octaves",
    kind: "keyboard",
    strings: [],
  },
  {
    id: "sax-alto",
    family: "Saxophone",
    variant: "alto",
    detail: "en mi♭ — un do écrit sonne un mi♭, une sixte majeure plus bas",
    kind: "wind",
    // Aucune corde : le saxophone n'a ni manche ni clavier, et ses doigtés se
    // lisent sur un schéma de clés.
    strings: [],
    transpose: ALTO_TRANSPOSE,
  },
];

/** Les familles, dans l'ordre du menu, chacune avec ses variantes. */
export const FAMILIES: { name: string; instruments: Instrument[] }[] =
  INSTRUMENTS.reduce<{ name: string; instruments: Instrument[] }[]>(
    (families, instrument) => {
      const family = families.find((entry) => entry.name === instrument.family);
      if (family) family.instruments.push(instrument);
      else
        families.push({ name: instrument.family, instruments: [instrument] });
      return families;
    },
    [],
  );

export const DEFAULT_INSTRUMENT = INSTRUMENTS[0];

export function instrumentById(id: string): Instrument {
  return (
    INSTRUMENTS.find((candidate) => candidate.id === id) ?? DEFAULT_INSTRUMENT
  );
}
