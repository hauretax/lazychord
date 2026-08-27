import assert from "node:assert/strict";
import { test } from "node:test";

import {
  newComposition,
  newLane,
  newStep,
  type Composition,
} from "./composition.ts";
import { instrumentById } from "./instruments.ts";
import { buildPdf } from "./pdf.ts";
import { shapesFor } from "./shapes.ts";
import { tabSheet } from "./tab-sheet.ts";
import { tablature } from "./tablature.ts";
import { chordTypeById } from "./theory.ts";

const UKE = instrumentById("ukulele");
const GUITAR = instrumentById("guitar");

function song(): Composition {
  const base = newComposition("C", "Au clair de la lune", "c1");
  return {
    ...base,
    tempo: 100,
    division: 2,
    steps: [
      newStep("C", "major", 4),
      newStep("F", "major", 4),
      newStep("G", "dom7", 4),
      newStep("C", "major", 4),
    ],
    lanes: [
      {
        ...newLane("thème"),
        notes: [
          { at: 0, row: 0, shift: 0, length: 1 },
          { at: 2, row: 1, shift: 0, length: 1 },
        ],
      },
    ],
    texts: [
      { at: 0, kind: "parole", text: "au" },
      { at: 1, kind: "parole", text: "clair" },
    ],
  };
}

/**
 * L'invariant dont dépend toute la lisibilité.
 *
 * Une tablature se lit verticalement : le chiffre de la corde 1 et celui de la
 * corde 4 doivent tomber dans la même colonne, sinon on ne sait plus ce qui se
 * joue ensemble. Comme tout est dessiné à chasse fixe au même endroit, il
 * suffit — et il faut — que les rangées aient rigoureusement la même longueur.
 */
test("toutes les rangées d'un système ont la même longueur", () => {
  for (const instrument of [UKE, GUITAR]) {
    for (const bars of [1, 2, 4]) {
      const sheet = tablature(song(), instrument, bars);
      for (const system of sheet.systems) {
        const width = system.measures.length;
        assert.equal(system.chords.length, width, "accords désalignés");
        assert.equal(system.lyrics.length, width, "paroles désalignées");
        for (const line of system.strings) {
          assert.equal(
            line.frets.length,
            width,
            `corde ${line.label} désalignée`,
          );
        }
      }
    }
  }
});

/**
 * Une corde se numérote par sa place, jamais par sa hauteur.
 *
 * C'est le piège du ukulélé sol aigu : sa quatrième corde sonne plus haut que
 * la troisième et la deuxième. Trier par hauteur donnerait une feuille
 * acoustiquement logique et illisible — le sol s'y retrouverait en deuxième
 * ligne, là où tout ukuléliste le cherche en bas.
 */
test("les cordes sont numérotées comme les musiciens les comptent", () => {
  const uke = tablature(song(), UKE, 1);
  assert.deepEqual(
    uke.systems[0].strings.map((line) => line.label),
    ["1 A", "2 E", "3 C", "4 G"],
  );

  const guitar = tablature(song(), GUITAR, 1);
  assert.deepEqual(
    guitar.systems[0].strings.map((line) => line.label),
    ["1 E", "2 B", "3 G", "4 D", "5 A", "6 E"],
  );
});

test("le premier accord est écrit avec son vrai doigté", () => {
  const sheet = tablature(song(), UKE, 4);
  const system = sheet.systems[0];

  // Le Do d'usage au ukulélé est 0003 : sol, do et mi à vide, la en 3e case.
  // On lit la colonne 1, juste après la barre de mesure.
  const column = system.strings.map((line) => line.frets[1]);
  assert.deepEqual(column, ["3", "0", "0", "0"], "ce n'est pas le Do d'usage");

  // Et ce doigté doit venir de la base, pas d'une invention.
  const [shape] = shapesFor(UKE, "C", chordTypeById("major"));
  assert.deepEqual(shape.frets, [0, 0, 0, 3]);
});

test("les paroles et les mesures tombent sur les bonnes colonnes", () => {
  const sheet = tablature(song(), UKE, 4);
  const system = sheet.systems[0];

  assert.equal(system.measures[1], "1");
  assert.equal(system.chords.slice(1, 2), "C");
  assert.equal(system.lyrics.slice(1, 3), "au");

  // Le deuxième temps est six caractères plus loin : deux subdivisions de
  // trois. Se tromper ici décalerait toutes les paroles d'un temps.
  assert.equal(system.lyrics.slice(7, 12), "clair");
});

test("un instrument sans manche le dit au lieu de mentir", () => {
  const piano = tablature(song(), instrumentById("piano"), 4);
  assert.equal(piano.systems[0].strings.length, 0);
  assert.ok(
    piano.warnings.some((warning) => warning.includes("pas de manche")),
    "la feuille doit dire pourquoi elle n'a pas de tablature",
  );

  // Les accords et les paroles, eux, restent : la feuille sert encore.
  assert.ok(piano.systems[0].chords.includes("C"));
  assert.ok(piano.systems[0].lyrics.includes("au"));
});

test("une grille vide ne fabrique pas une feuille cassée", () => {
  const empty = { ...song(), steps: [], lanes: [], texts: [] };
  assert.doesNotThrow(() => tablature(empty, UKE, 4));
  assert.doesNotThrow(() => tabSheet(empty, UKE));
});

/* ------------------------------------------------------------------ Le PDF */

/**
 * Le test qui décide si le fichier s'ouvre.
 *
 * La table de références croisées donne la position en octets de chaque objet.
 * Une erreur d'un seul octet — un accent compté pour un caractère mais écrit
 * sur deux, par exemple — et le lecteur refuse tout le document. On relit donc
 * la table et on vérifie que chaque décalage tombe bien sur son objet.
 */
test("les décalages du PDF pointent sur leurs objets", () => {
  const data = tabSheet(song(), UKE);
  const text = Array.from(data, (byte) => String.fromCharCode(byte)).join("");

  assert.ok(text.startsWith("%PDF-1.4"), "en-tête absent");
  assert.ok(text.endsWith("%%EOF\n"), "fin de fichier absente");

  const start = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(Number.isFinite(start), "startxref illisible");
  assert.equal(text.slice(start, start + 4), "xref", "startxref tombe à côté");

  const header = /xref\n0 (\d+)\n/.exec(text.slice(start));
  const count = Number(header?.[1]);
  const table = start + (header?.[0].length ?? 0);

  // Chaque entrée fait exactement vingt octets, l'entrée 0 comprise — c'est
  // l'objet libre, qui n'existe pas mais occupe sa place dans la table.
  for (let index = 1; index < count; index++) {
    const entry = text.slice(table + index * 20, table + (index + 1) * 20);
    const offset = Number(entry.slice(0, 10));
    assert.equal(
      text.slice(offset, offset + `${index} 0 obj`.length),
      `${index} 0 obj`,
      `l'objet ${index} n'est pas là où la table le dit`,
    );
  }
});

test("le PDF encode les accents et les signes musicaux", () => {
  const compo = { ...song(), name: "Été à Nîmes", key: "F#" };
  const data = tabSheet(compo, UKE);
  const text = Array.from(data, (byte) => String.fromCharCode(byte)).join("");

  // Les accents existent en WinAnsi : ils passent tels quels, sur un octet.
  assert.ok(text.includes("Été à Nîmes"), "accents perdus");
  // Le dièse musical, lui, n'existe pas dans la police : il devient « # »,
  // comme sur n'importe quelle grille imprimée.
  assert.ok(text.includes("F# majeur"), "le dièse n'a pas été traduit");
  assert.ok(!text.includes("♯"), "un caractère hors table a été écrit");
});

test("une parenthèse dans un titre ne casse pas le fichier", () => {
  // Les parenthèses délimitent les chaînes en PDF : non échappées, elles
  // referment la chaîne au milieu du titre et le reste du flux part en vrille.
  const data = buildPdf(
    [
      {
        items: [
          {
            kind: "text",
            x: 10,
            y: 10,
            size: 10,
            font: "sans",
            text: "a (b) \\ c",
          },
        ],
      },
    ],
    "Titre (avec parenthèses)",
  );
  const text = Array.from(data, (byte) => String.fromCharCode(byte)).join("");
  assert.ok(text.includes("a \\(b\\) \\\\ c"), "échappement manquant");
});

test("une longue chanson tient sur plusieurs pages", () => {
  const long: Composition = {
    ...song(),
    steps: Array.from({ length: 120 }, (_, index) =>
      newStep(index % 2 === 0 ? "C" : "G", "major", 4),
    ),
  };
  const data = tabSheet(long, GUITAR);
  const text = Array.from(data, (byte) => String.fromCharCode(byte)).join("");
  const pages = Number(/\/Count (\d+)/.exec(text)?.[1]);

  assert.ok(pages > 1, `une seule page pour 120 mesures (${pages})`);
  // Et la pagination doit rester cohérente : autant de pages annoncées que
  // d'objets Page écrits.
  assert.equal((text.match(/\/Type \/Page[^s]/g) ?? []).length, pages);
});

/**
 * Où la main se tient.
 *
 * Une hauteur se trouve à quatre ou cinq endroits du manche et la feuille n'en
 * imprime qu'un. C'était toujours le plus bas, sans que rien ne le dise ni ne
 * permette d'en changer : une chanson entière collée au sillet, y compris quand
 * elle se joue ailleurs.
 */
test("la position de main déplace ce que la feuille imprime", () => {
  // Le do central se trouve en 1re case de la corde de si, en 5e du sol, en
  // 10e du ré, en 15e du la. La mélodie l'attaque au premier temps.
  // Les cases s'écrivent sur trois caractères, complétés de tirets : on lit la
  // colonne du premier temps et on retire le remplissage.
  const at = (hand: number) =>
    tablature(song(), GUITAR, 4, hand).systems[0].strings.map((line) =>
      line.frets.slice(1, 3).replace(/-/g, ""),
    );

  assert.deepEqual(at(0)[1], "1", "au sillet, le do se prend en 1re case");
  assert.deepEqual(
    at(5)[2],
    "5",
    "en 5e position, il passe sur la corde de sol",
  );
  assert.deepEqual(at(7)[3], "10", "en 7e position, sur la corde de ré");
});

test("la position de main déplace aussi le doigté des accords", () => {
  // Trois Do majeur à la guitare : x32010, x35553, xx5558. La main choisit.
  const first = (hand: number) =>
    tablature(song(), GUITAR, 4, hand).systems[0].strings.map(
      (line) => line.frets[1],
    );

  assert.deepEqual(first(0), ["0", "1", "0", "2", "3", "x"]);
  // En 5e position, c'est le doigté du haut du manche qui vient — et la
  // conduite des voix y garde les suivants.
  assert.deepEqual(first(5).slice(0, 2), ["8", "5"]);
});

test("la feuille dit d'où elle part", () => {
  assert.ok(!tablature(song(), GUITAR, 4).detail.includes("main en"));
  assert.ok(tablature(song(), GUITAR, 4, 5).detail.includes("main en 5e case"));
  // Un instrument sans manche n'a pas de position de main à annoncer.
  assert.ok(
    !tablature(song(), instrumentById("piano"), 4, 5).detail.includes(
      "main en",
    ),
  );
});

test("sans consigne, la feuille est exactement celle d'avant", () => {
  for (const instrument of [UKE, GUITAR]) {
    const plain = tablature(song(), instrument, 4);
    const zero = tablature(song(), instrument, 4, 0);
    assert.deepEqual(zero, plain);
  }
});
