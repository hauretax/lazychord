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
 *
 * Ce que le dessin ne dit pas, et que `positionsOfNote` dit : la même note se
 * retrouve plus haut sur le manche, autant de fois qu'il reste de cases.
 */
export function noteOnFretboard(instrument: Instrument, note: Note): Shape {
  const frets = instrument.strings.map(() => MUTED);

  for (const place of positionsOfNote(instrument, note, FRET_COUNT)) {
    // Une seule case par corde : la fenêtre est trop étroite pour en tenir deux.
    if (frets[place.string] === MUTED) frets[place.string] = place.fret;
  }

  return { frets, baseFret: 1 };
}

// ------------------------------------------------- Toutes les autres façons

/**
 * Jusqu'où on accepte de monter sur le manche.
 *
 * Au-delà, ce n'est plus une position mais une acrobatie : la case existe, la
 * main n'y va pas. La limite est la même partout — une note ne doit pas être
 * jouable dans un coin de l'app et introuvable dans un autre.
 */
export const MAX_FRET = 15;

/** Un endroit du manche : une corde, et la case où le doigt se pose. */
export interface Position {
  /** Le rang de la corde dans l'ordre du diagramme, de gauche à droite. */
  string: number;
  /** La case, 0 pour la corde à vide. */
  fret: number;
}

/**
 * Toutes les cases où sonne une hauteur, la plus basse d'abord.
 *
 * C'est ce qui sépare une corde d'un clavier : au piano une note a une touche
 * et une seule, sur un manche elle en a quatre ou cinq. Tant que l'app n'en
 * montrait qu'une, elle laissait croire qu'il n'y en avait qu'une.
 *
 * À égalité de case, la corde la plus aiguë passe devant : une mélodie se joue
 * en haut du manche, et c'est là que la main va la chercher. L'ordre est celui
 * que suit la tablature — les deux doivent tomber sur la même case, sans quoi
 * la feuille et l'écran ne parleraient pas du même geste.
 */
export function positionsOfPitch(
  instrument: Instrument,
  midi: number,
  maxFret = MAX_FRET,
): Position[] {
  const found: Position[] = [];

  // De la dernière corde du diagramme vers la première : c'est ce parcours,
  // conservé par un tri stable, qui donne la priorité à la corde aiguë.
  for (let string = instrument.strings.length - 1; string >= 0; string--) {
    const fret = midi - pitch(instrument.strings[string]);
    if (fret < 0 || fret > maxFret) continue;
    found.push({ string, fret });
  }

  return found.sort((a, b) => a.fret - b.fret);
}

/**
 * Toutes les cases où sonne cette note, quelle que soit son octave.
 *
 * On cherche la classe de hauteur et non la hauteur : « où est le do ? » n'a
 * pas de réponse unique sur un manche, et le do de la douzième case est le
 * même do que celui de la corde à vide — une octave au-dessus, pas une autre
 * note.
 */
export function positionsOfNote(
  instrument: Instrument,
  note: Note,
  maxFret = MAX_FRET,
): Position[] {
  const target = pitchClass(note);
  const found: Position[] = [];

  for (let string = instrument.strings.length - 1; string >= 0; string--) {
    const open = pitch(instrument.strings[string]);
    for (let fret = 0; fret <= maxFret; fret++) {
      if ((open + fret) % 12 === target) found.push({ string, fret });
    }
  }

  return found.sort((a, b) => a.fret - b.fret);
}

/**
 * Celle des positions que prend une main posée à la case `hand`.
 *
 * La règle tient en une phrase : la case la plus basse à partir de là où la
 * main se tient. Une corde à vide reste toujours prise, où que soit la main —
 * elle ne coûte aucun doigt et aucun instrumentiste ne monte chercher plus
 * haut ce qu'il a sous le sillet.
 *
 * Rien n'est jamais rendu injouable : si la note n'existe pas dans la position
 * demandée, on la reprend là où elle est. Une note muette serait pire qu'une
 * note qui redescend d'une case.
 */
export function positionInHand(
  places: Position[],
  hand: number,
): Position | undefined {
  return (
    places.find((place) => place.fret === 0 || place.fret >= hand) ?? places[0]
  );
}

/** La case la plus basse où un doigt se pose, 0 si l'accord sonne tout à vide. */
export function lowestFret(shape: Shape): number {
  const pressed = shape.frets.filter((fret) => fret > 0);
  return pressed.length === 0 ? 0 : Math.min(...pressed);
}

/**
 * Les mêmes doigtés, en commençant par ceux qui tombent à partir de `hand`.
 *
 * On **réordonne**, on ne retire pas. Un accord n'existe pas toujours là où on
 * pose la main, et une carte vide serait la pire réponse possible à
 * « montre-le-moi plus haut ». Ce qui est demandé passe donc devant, le reste
 * suit, et rien ne disparaît.
 *
 * Ce qui suit remonte, lui, au lieu de redescendre : quand rien n'atteint la
 * case demandée, c'est le doigté le plus haut qu'on veut voir, pas celui du
 * sillet. Demander la douzième case sur un accord qui s'arrête à la cinquième
 * doit donner la cinquième — la réponse la moins fausse à la question posée.
 */
export function shapesFrom(shapes: Shape[], hand: number): Shape[] {
  if (hand <= 0) return shapes;

  // À partir de la main, dans l'ordre de la base : le plus courant d'abord.
  const above = shapes.filter((shape) => lowestFret(shape) >= hand);
  const below = shapes
    .filter((shape) => lowestFret(shape) < hand)
    .sort((a, b) => lowestFret(b) - lowestFret(a));

  return [...above, ...below];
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
