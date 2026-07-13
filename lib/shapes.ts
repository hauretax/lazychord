/**
 * La consultation des doigtés, et ce qu'il faut pour les dessiner.
 *
 * On a d'abord essayé de *déduire* les doigtés de l'accordage, en énumérant les
 * cases possibles et en classant les combinaisons. Ça marchait — mais ça sortait
 * des positions justes que personne ne joue (un Do mineur en 0036 plutôt qu'en
 * 0333). Un outil de référence doit montrer les formes que les musiciens ont
 * réellement sous les doigts : on consulte donc de vrais doigtés.
 */
import { SHAPES, type RawShape } from "./chord-shapes.ts";
import type { Instrument } from "./instruments.ts";
import { pitch, pitchClass, type ChordType, type Note } from "./theory.ts";

/** Corde étouffée, qu'on ne fait pas sonner. */
export const MUTED = -1;

/** Le nombre de cases d'un diagramme. */
export const FRET_COUNT = 5;

export interface Shape {
  /** La case par corde, dans l'ordre du diagramme. 0 = à vide, -1 = étouffée. */
  frets: number[];
  /** La première case affichée : 1 quand on voit le sillet, sinon plus haut. */
  baseFret: number;
  /** Un barré, quand un doigt couché couvre plusieurs cordes voisines. */
  barre?: { fret: number; from: number; to: number };
}

/**
 * Les doigtés d'un accord, du plus courant au moins évident.
 *
 * La recherche se fait sur la hauteur de la fondamentale, pas sur son nom : le
 * Mi♯ de Fa♯ majeur retombe ainsi sur les formes de Fa, puisque c'est la même
 * note sous les doigts.
 */
export function shapesFor(
  instrument: Instrument,
  root: Note,
  type: ChordType,
): Shape[] {
  if (!instrument.shapes) return [];

  // Le décalage rattrape les instruments qui sont une transposition exacte d'un
  // autre : le baryton, cinq demi-tons sous le ukulélé, joue un Do avec le
  // doigté du Fa. On ne bricole pas la forme — on lit une autre case du tableau.
  const offset = instrument.shapeOffset ?? 0;
  const lookup = (((pitchClass(root) + offset) % 12) + 12) % 12;

  const positions = SHAPES[instrument.shapes]?.[lookup]?.[type.id];
  if (!positions) return [];
  return positions.map(describe);
}

/**
 * Où poser le doigt pour faire sonner une note, dans les premières cases.
 *
 * La fenêtre du diagramme couvre six demi-tons (la corde à vide, puis cinq
 * cases) : une hauteur donnée n'y tombe donc qu'une fois par corde au plus, ou
 * pas du tout — et cette corde reste alors muette sur le dessin.
 */
export function noteOnFretboard(instrument: Instrument, note: Note): Shape {
  const target = pitchClass(note);

  const frets = instrument.strings.map((string) => {
    const open = pitch(string);
    for (let fret = 0; fret <= FRET_COUNT; fret++) {
      if ((open + fret) % 12 === target) return fret;
    }
    return MUTED;
  });

  return { frets, baseFret: 1 };
}

function describe({ f: frets, b: barres }: RawShape): Shape {
  const pressed = frets.filter((fret) => fret > 0);
  if (pressed.length === 0) return { frets, baseFret: 1 };

  const highest = Math.max(...pressed);

  // Tant que l'accord tient près du sillet, on montre le sillet : c'est le
  // repère qui dit au lecteur où poser la main.
  const baseFret = highest <= FRET_COUNT ? 1 : Math.min(...pressed);

  return { frets, baseFret, barre: barreAt(frets, barres?.[0]) };
}

/**
 * L'étendue d'un barré : de la première à la dernière corde pressée à cette
 * case. On ne devine pas *si* l'accord est barré — la base le dit ; le déduire
 * marquait comme barrés des accords qui se jouent à doigts séparés.
 */
function barreAt(
  frets: number[],
  fret: number | undefined,
): { fret: number; from: number; to: number } | undefined {
  if (fret === undefined) return undefined;
  const from = frets.indexOf(fret);
  const to = frets.lastIndexOf(fret);
  if (from === -1 || from === to) return undefined;
  return { fret, from, to };
}
