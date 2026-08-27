/**
 * La tablature : ce qu'on emporte sur le pupitre.
 *
 * Un écran ne se pose pas sur un lutrin, ne se griffonne pas, et s'éteint au
 * milieu d'un couplet. Une feuille, si. Ce fichier met la composition sous la
 * forme que les guitaristes et les ukulélistes lisent réellement : une ligne
 * par corde, un chiffre par case, et le tout aligné sur les temps.
 *
 * ## Pourquoi une grille de caractères
 *
 * Tout est calculé en **colonnes de texte**, pas en points. Une tablature vit
 * de son alignement vertical — un chiffre décalé d'un demi-caractère et on ne
 * sait plus sur quel temps il tombe. En construisant chaque rangée comme une
 * chaîne de même longueur, puis en les dessinant à chasse fixe au même endroit,
 * l'alignement est vrai par construction : il n'y a rien à mesurer, donc rien
 * à rater.
 *
 * ## Ce qui est imprimé est ce qui est joué
 *
 * Le doigté de chaque accord est choisi par la même conduite des voix que la
 * lecture — celle qui bouge le moins depuis l'accord précédent. La feuille et
 * le haut-parleur disent donc la même chose, ce qui serait faux si l'un prenait
 * la première position et l'autre la plus proche.
 *
 * ## Où la main se tient
 *
 * Un même son se trouve à quatre ou cinq endroits d'un manche, et une feuille
 * n'en imprime qu'un. Longtemps c'était toujours le plus bas, sans que rien ne
 * le dise ni ne permette d'en changer — une chanson entière collée au sillet.
 * `hand` ouvre ce choix : la case où la main se tient, et à partir de laquelle
 * on cherche. Elle est écrite en tête de la feuille, parce qu'une tablature qui
 * ne dit pas d'où elle part est une tablature qu'on ne peut pas discuter.
 */
import {
  intoBars,
  rowPitch,
  stepAt,
  totalBeats,
  type Composition,
} from "./composition.ts";
import type { Instrument } from "./instruments.ts";
import {
  MAX_FRET,
  MUTED,
  lowestFret,
  positionInHand,
  positionsOfPitch,
  shapesFor,
  type Shape,
} from "./shapes.ts";
import { chordTypeById, formatNote, pitch, type Note } from "./theory.ts";
import { travel } from "./voicing.ts";

/** Le nombre de caractères qu'occupe une subdivision. */
const CELL = 3;

/**
 * Les positions de main qu'on peut demander, en cases.
 *
 * Ce sont les repères du manche, ceux qu'on a sous les yeux en jouant : le
 * sillet d'abord — la feuille d'avant, celle qui ne demandait rien — puis les
 * cases marquées d'un point.
 */
export const HAND_POSITIONS = [0, 3, 5, 7, 9, 12];

export interface TabString {
  /** « 1 A » : le numéro de corde, puis sa note à vide. */
  label: string;
  /** La ligne de tablature, en caractères. */
  frets: string;
}

export interface TabSystem {
  /** Les numéros de mesure. */
  measures: string;
  /** Les accords, posés au début de leur mesure. */
  chords: string;
  strings: TabString[];
  /** Les paroles, alignées sur les mêmes colonnes. */
  lyrics: string;
  /** Vrai si au moins une parole y figure : sinon on ne dessine pas la rangée. */
  hasLyrics: boolean;
}

export interface Tablature {
  title: string;
  /** « Do majeur · 90 bpm · 4/4 · Ukulélé sol aigu ». */
  detail: string;
  systems: TabSystem[];
  /** La largeur du plus grand libellé de corde, en caractères. */
  labelWidth: number;
  /**
   * Ce que la feuille ne peut pas dire, quand il y a lieu de le dire : un
   * instrument sans manche, une note hors de portée.
   */
  warnings: string[];
}

/** Pose un texte dans une rangée, sans jamais l'allonger. */
function put(row: string[], at: number, text: string): void {
  for (let i = 0; i < text.length && at + i < row.length; i++) {
    row[at + i] = text[i];
  }
}

/**
 * Où jouer une hauteur, sur quelle corde.
 *
 * Un même son se trouve à plusieurs endroits du manche : `positionsOfPitch` les
 * donne tous, `positionInHand` choisit. Sans consigne, c'est la case la plus
 * basse — ce que fait une main qui reste près du sillet tant qu'elle le peut.
 * `hand` la déplace : demander la cinquième position, c'est demander à ne pas
 * redescendre au sillet à chaque note.
 *
 * La ligne rendue est celle de la **tablature**, miroir de l'ordre du
 * diagramme : la première corde s'écrit en haut.
 */
function placeNote(
  instrument: Instrument,
  midi: number,
  hand: number,
): { line: number; fret: number } | null {
  const place = positionInHand(positionsOfPitch(instrument, midi), hand);
  if (!place) return null;

  return {
    line: instrument.strings.length - 1 - place.string,
    fret: place.fret,
  };
}

/**
 * Le doigté qui tombe le plus près de la main.
 *
 * Il ne sert qu'au **premier** accord : les suivants sont choisis par la
 * conduite des voix, qui les y ramène d'elle-même. Sans lui, une feuille
 * demandée en cinquième position commencerait quand même au sillet — et comme
 * chaque accord suit le précédent, elle y resterait jusqu'au bout.
 */
function nearHand(shapes: Shape[], hand: number): Shape {
  let best = shapes[0];
  let closest = Math.abs(lowestFret(best) - hand);

  for (const shape of shapes.slice(1)) {
    const distance = Math.abs(lowestFret(shape) - hand);
    if (distance < closest) {
      closest = distance;
      best = shape;
    }
  }

  return best;
}

/**
 * Le doigté de chaque accord, enchaîné comme il se joue.
 *
 * Même règle qu'au son : on garde la position la plus proche de la précédente.
 * Rendre les frettes et non les hauteurs, parce qu'une tablature parle de
 * cases — et qu'un même son se trouve à plusieurs endroits du manche.
 */
function chordShapes(
  composition: Composition,
  instrument: Instrument,
  hand: number,
): (number[] | null)[] {
  let previous: number[] | null = null;

  return composition.steps.map((step) => {
    let type;
    try {
      type = chordTypeById(step.typeId);
    } catch {
      return null;
    }

    const shapes = shapesFor(instrument, step.root, type);
    if (shapes.length === 0) return null;

    const sounding = (frets: number[]) =>
      frets
        .map((fret, string) =>
          fret === MUTED ? null : pitch(instrument.strings[string]) + fret,
        )
        .filter((value): value is number => value !== null);

    // Le premier accord n'a rien à suivre : c'est la position de main qui le
    // choisit. Sans consigne, on garde le doigté le plus courant, en tête.
    let best =
      !previous && hand > 0 ? nearHand(shapes, hand).frets : shapes[0].frets;

    if (previous) {
      let shortest = travel(previous, sounding(best));
      for (const shape of shapes.slice(1)) {
        const distance = travel(previous, sounding(shape.frets));
        if (distance < shortest - 0.001) {
          shortest = distance;
          best = shape.frets;
        }
      }
    }

    previous = sounding(best);
    return best;
  });
}

/**
 * La composition, mise en tablature.
 *
 * `barsPerSystem` décide de la largeur : c'est l'appelant qui sait combien de
 * mesures tiennent sur sa page, parce que lui seul connaît le corps de la
 * police.
 *
 * `hand` décide de l'endroit du manche. Une hauteur se trouve à quatre ou cinq
 * endroits, et la feuille n'en imprime qu'un : c'est un choix, il revient donc
 * à celui qui joue. Zéro garde l'ancienne feuille, celle qui reste au sillet.
 */
export function tablature(
  composition: Composition,
  instrument: Instrument,
  barsPerSystem: number,
  hand = 0,
): Tablature {
  const warnings: string[] = [];
  const bar = Math.max(1, composition.bar);
  const division = Math.max(1, composition.division);
  const bars = intoBars(composition.steps, bar);

  /*
   * Les cordes, dans l'ordre où une tablature les écrit : la première en haut.
   *
   * Et une corde se numérote par sa **place**, jamais par sa hauteur. La nuance
   * paraît byzantine et ne l'est pas : sur un ukulélé sol aigu, la quatrième
   * corde sonne plus haut que la troisième et la deuxième, et pourtant tout le
   * monde l'appelle la quatrième et l'écrit tout en bas. Trier par hauteur
   * donnerait une feuille acoustiquement logique que personne ne saurait lire —
   * un ukuléliste y chercherait son sol en bas et le trouverait en deuxième
   * ligne.
   *
   * L'ordre du modèle est celui du diagramme, de la corde la plus grave-numérotée
   * à la première ; la tablature est donc exactement son miroir.
   */
  const order = instrument.strings.map((_, index) => index).reverse();

  if (instrument.kind !== "fretted") {
    warnings.push(
      `${instrument.family} n’a pas de manche : la feuille donne les accords, les temps et les paroles, sans tablature.`,
    );
  }

  const shapes = chordShapes(composition, instrument, hand);
  const width = bar * division * CELL + 1;
  const systems: TabSystem[] = [];
  let missing = 0;
  let outOfReach = 0;

  for (let from = 0; from < bars.length; from += barsPerSystem) {
    const slice = bars.slice(from, from + barsPerSystem);
    const size = slice.length * width;

    const measures = Array.from({ length: size }, () => " ");
    const chords = Array.from({ length: size }, () => " ");
    const lyrics = Array.from({ length: size }, () => " ");
    const lines = order.map(() =>
      Array.from({ length: size }, (_, index) =>
        index % width === 0 ? "|" : "-",
      ),
    );

    slice.forEach((measure, index) => {
      const left = index * width;
      put(measures, left + 1, String(from + index + 1));
      put(chords, left, "|");
      put(lyrics, left, "|");

      for (let beat = 0; beat < bar; beat++) {
        const absolute = measure.beat + beat;
        if (absolute >= totalBeats(composition.steps)) break;

        const here = stepAt(composition.steps, absolute);
        const column = left + 1 + beat * division * CELL;

        // L'accord ne s'écrit qu'au temps où il commence : le répéter à chaque
        // temps ferait croire à quatre accords là où il n'y en a qu'un.
        if (
          here &&
          Math.abs(beatStart(composition, here.index) - absolute) < 1e-9
        ) {
          const symbol = chordName(composition, here.index);
          put(chords, column, symbol);

          const frets = shapes[here.index];
          if (frets && instrument.kind === "fretted") {
            order.forEach((string, line) => {
              const fret = frets[string];
              if (fret === undefined || fret === MUTED) {
                put(lines[line], column, "x");
                return;
              }
              put(lines[line], column, String(fret));
            });
          } else if (!frets && instrument.kind === "fretted") {
            missing++;
          }
        }

        // Les paroles du temps.
        const word = composition.texts.find(
          (text) => text.kind === "parole" && text.at === absolute,
        );
        if (word) put(lyrics, column, word.text);
      }
    });

    // Les notes de mélodie, par-dessus les accords : c'est la voix qu'on suit.
    if (instrument.kind === "fretted") {
      for (const lane of composition.lanes) {
        for (const note of lane.notes) {
          const beat = note.at / division;
          const measureIndex = Math.floor(beat / bar);
          if (measureIndex < from || measureIndex >= from + slice.length)
            continue;

          const midi = rowPitch(
            composition.key,
            note.row,
            note.shift,
            lane.octave,
          );
          const placed = placeNote(instrument, midi, hand);
          if (!placed) {
            outOfReach++;
            continue;
          }

          const cell = note.at - measureIndex * bar * division;
          const column = (measureIndex - from) * width + 1 + cell * CELL;
          put(lines[placed.line], column, String(placed.fret));
        }
      }
    }

    systems.push({
      measures: measures.join(""),
      chords: chords.join(""),
      lyrics: lyrics.join(""),
      // On retire les barres de mesure *avant* de regarder s'il reste quelque
      // chose : les couper en dernier laissait les espaces intérieurs compter
      // pour du texte, et une rangée de paroles vide se dessinait sous chaque
      // système muet.
      hasLyrics: lyrics.join("").replace(/\|/g, "").trim().length > 0,
      strings: order.map((string, line) => ({
        label: `${line + 1} ${formatNote(bare(instrument.strings[string]))}`,
        frets: lines[line].join(""),
      })),
    });
  }

  if (missing > 0) {
    warnings.push(
      `${missing} accord(s) n’ont aucun doigté connu sur cet instrument : leur nom est écrit, la tablature reste vide.`,
    );
  }
  if (outOfReach > 0) {
    warnings.push(
      `${outOfReach} note(s) de mélodie tombent au-delà de la ${MAX_FRET}e case et ne sont pas écrites.`,
    );
  }

  const labelWidth = systems[0]
    ? Math.max(...systems[0].strings.map((line) => line.label.length))
    : 0;

  return {
    title: composition.name.trim() || "Sans titre",
    detail: [
      `${formatNote(composition.key)} majeur`,
      `${composition.tempo} bpm`,
      `${bar}/4`,
      `${instrument.family}${instrument.family === instrument.variant ? "" : ` ${instrument.variant}`}`,
      // Ce qui est imprimé est ce qui est joué : la feuille dit où la main se
      // tient, sinon deux tablatures de la même chanson se contrediraient sans
      // que rien n'explique pourquoi.
      ...(hand > 0 && instrument.kind === "fretted"
        ? [`main en ${hand}e case`]
        : []),
    ].join(" · "),
    systems,
    labelWidth,
    warnings,
  };
}

/** Le temps où commence l'accord numéro `index`. */
function beatStart(composition: Composition, index: number): number {
  let beat = 0;
  for (let i = 0; i < index; i++) beat += composition.steps[i].beats;
  return beat;
}

function chordName(composition: Composition, index: number): string {
  const step = composition.steps[index];
  try {
    return formatNote(step.root) + chordTypeById(step.typeId).suffix;
  } catch {
    return formatNote(step.root);
  }
}

/** Retire l'octave d'une note : « G4 » → « G ». */
function bare(note: Note): Note {
  return note.replace(/-?\d+$/, "");
}

/** Combien de caractères occupe une mesure, subdivision comprise. */
export function barChars(composition: Composition): number {
  return (
    Math.max(1, composition.bar) * Math.max(1, composition.division) * CELL + 1
  );
}
