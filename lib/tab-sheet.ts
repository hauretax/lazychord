/**
 * La feuille : la tablature posée sur des pages A4.
 *
 * Le partage des rôles est volontaire. `tablature.ts` décide de la musique et
 * ne connaît que des colonnes de caractères ; ce fichier décide de la
 * typographie et ne connaît rien à la musique ; `pdf.ts` écrit des octets. On
 * peut donc changer la mise en page sans risquer de décaler un chiffre de
 * tablature, ce qui serait la faute la plus grave et la plus discrète.
 */
import type { Composition } from "./composition.ts";
import type { Instrument } from "./instruments.ts";
import {
  PAGE_HEIGHT,
  PAGE_WIDTH,
  buildPdf,
  textWidth,
  type PdfItem,
  type PdfPage,
} from "./pdf.ts";
import { barChars, tablature } from "./tablature.ts";

const MARGIN = 44;
const BODY = PAGE_WIDTH - MARGIN * 2;

/*
 * Le corps de la tablature.
 *
 * Huit points, et le choix se joue à la demi-unité : à 8,5 une mesure de
 * quatre temps en croches réclame 127 points et il n'en tient que trois par
 * ligne, laissant un tiers de la feuille blanc. À 8, elle en réclame 120 et
 * quatre entrent — la mise en page attendue d'une grille, et une page qui
 * porte un tiers de musique en plus. Courier reste franchement lisible à cette
 * taille, c'est une police faite pour les machines à écrire.
 */
const MONO = 8;
const LINE = MONO * 1.42;

/**
 * Combien de mesures tiennent sur une ligne.
 *
 * On mesure plutôt que de deviner : la largeur d'une mesure dépend de la
 * subdivision choisie, et une grille en doubles croches est deux fois plus
 * large qu'en croches. Au moins une mesure de toute façon — mieux vaut
 * déborder un peu que rendre une feuille vide.
 */
function barsPerSystem(composition: Composition, labelWidth: number): number {
  const available = BODY - textWidth(" ".repeat(labelWidth + 1), MONO, "mono");
  const bar = textWidth(" ".repeat(barChars(composition)), MONO, "mono");
  return Math.max(1, Math.floor(available / bar));
}

/**
 * La composition, en PDF prêt à imprimer.
 *
 * On calcule la tablature deux fois, et ce n'est pas une étourderie : la
 * largeur des libellés de corde décide du nombre de mesures par ligne, et le
 * nombre de mesures par ligne décide de la tablature. Un premier passage donne
 * la mesure, le second la met en page. C'est moins cher que de faire deviner à
 * l'un ce que l'autre sait.
 *
 * `hand` est la case où la main se tient : elle décide de l'endroit du manche
 * où la feuille écrit ses chiffres. Zéro reste au sillet, comme avant.
 */
export function tabSheet(
  composition: Composition,
  instrument: Instrument,
  hand = 0,
): Uint8Array {
  const probe = tablature(composition, instrument, 1, hand);
  const sheet = tablature(
    composition,
    instrument,
    barsPerSystem(composition, probe.labelWidth),
    hand,
  );

  const left =
    MARGIN + textWidth(" ".repeat(sheet.labelWidth + 1), MONO, "mono");
  const pages: PdfPage[] = [];
  let items: PdfItem[] = [];
  let y = MARGIN;

  const newPage = () => {
    if (items.length > 0) pages.push({ items });
    items = [];
    y = MARGIN;
  };

  // L'en-tête : le titre, puis ce qu'il faut savoir avant de jouer une note.
  items.push({
    kind: "text",
    x: MARGIN,
    y: y + 16,
    size: 17,
    font: "sans-bold",
    text: sheet.title,
  });
  y += 24;
  items.push({
    kind: "text",
    x: MARGIN,
    y: y + 8,
    size: 9.5,
    font: "sans",
    text: sheet.detail,
    grey: 0.45,
  });
  y += 26;

  for (const system of sheet.systems) {
    // Un système ne se coupe jamais en deux : le lire à cheval sur deux pages
    // serait pire que de laisser un blanc en bas de la précédente.
    const height =
      LINE * (system.strings.length + (system.hasLyrics ? 3 : 2)) + 14;
    if (y + height > PAGE_HEIGHT - MARGIN) newPage();

    items.push({
      kind: "text",
      x: left,
      y: y + MONO,
      size: MONO,
      font: "mono",
      text: system.measures,
      grey: 0.5,
    });
    y += LINE;

    items.push({
      kind: "text",
      x: left,
      y: y + MONO,
      size: MONO,
      font: "mono",
      text: system.chords,
    });
    y += LINE * 1.15;

    for (const line of system.strings) {
      items.push({
        kind: "text",
        x: MARGIN,
        y: y + MONO,
        size: MONO,
        font: "mono",
        text: line.label,
        grey: 0.45,
      });
      items.push({
        kind: "text",
        x: left,
        y: y + MONO,
        size: MONO,
        font: "mono",
        text: line.frets,
      });
      y += LINE;
    }

    if (system.hasLyrics) {
      y += LINE * 0.15;
      items.push({
        kind: "text",
        x: left,
        y: y + MONO,
        size: MONO,
        font: "mono",
        text: system.lyrics,
        grey: 0.3,
      });
      y += LINE;
    }

    y += 12;
  }

  // Ce que la feuille ne dit pas, dit à la fin plutôt que par omission.
  if (sheet.warnings.length > 0) {
    if (y + 16 * sheet.warnings.length > PAGE_HEIGHT - MARGIN) newPage();
    y += 6;
    items.push({
      kind: "line",
      x1: MARGIN,
      y1: y,
      x2: PAGE_WIDTH - MARGIN,
      y2: y,
      grey: 0.75,
    });
    y += 12;
    for (const warning of sheet.warnings) {
      items.push({
        kind: "text",
        x: MARGIN,
        y: y + 8,
        size: 8,
        font: "sans",
        text: warning,
        grey: 0.5,
      });
      y += 12;
    }
  }

  if (items.length > 0) pages.push({ items });
  return buildPdf(pages, sheet.title);
}
