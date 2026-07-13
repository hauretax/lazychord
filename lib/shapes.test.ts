import assert from "node:assert/strict";
import { test } from "node:test";

import { instrumentById, INSTRUMENTS } from "./instruments.ts";
import { FRET_COUNT, MUTED, noteOnFretboard, shapesFor } from "./shapes.ts";
import {
  CHORD_TYPES,
  chordNotes,
  chordTypeById,
  diatonicChords,
  pitch,
  pitchClass,
  type ChordType,
} from "./theory.ts";

const UKULELE = instrumentById("ukulele");
const LOW_G = instrumentById("ukulele-low-g");
const BARITONE = instrumentById("ukulele-baritone");
const GUITAR = instrumentById("guitar");
const GUITALELE = instrumentById("guitalele");

/** Les instruments à cordes : le piano n'a pas de doigté à consulter. */
const FRETTED = INSTRUMENTS.filter((instrument) => instrument.kind === "fretted");

const ALL_ROOTS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

function type(id: string): ChordType {
  return chordTypeById(id);
}

/** "0003", et "x" pour une corde étouffée — comme sur une grille d'accords. */
function render(frets: number[]): string {
  return frets.map((fret) => (fret === MUTED ? "x" : String(fret))).join("");
}

function first(instrument = UKULELE, root = "C", id = "major"): string {
  return render(shapesFor(instrument, root, type(id))[0].frets);
}

test("les doigtés d'usage du ukulélé", () => {
  assert.equal(first(UKULELE, "C", "major"), "0003");
  assert.equal(first(UKULELE, "F", "major"), "2010");
  assert.equal(first(UKULELE, "G", "major"), "0232");
  assert.equal(first(UKULELE, "A", "minor"), "2000");
  assert.equal(first(UKULELE, "D", "minor"), "2210");
  assert.equal(first(UKULELE, "E", "dom7"), "1202");
  assert.equal(first(UKULELE, "Bb", "major"), "3211");
  assert.equal(first(UKULELE, "C", "minor"), "0333");
});

test("les doigtés d'usage de la guitare", () => {
  assert.equal(first(GUITAR, "C", "major"), "x32010");
  assert.equal(first(GUITAR, "G", "major"), "320003");
  assert.equal(first(GUITAR, "D", "major"), "xx0232");
  assert.equal(first(GUITAR, "E", "minor"), "022000");
  assert.equal(first(GUITAR, "F", "major"), "133211");
});

test("le ukulélé sol grave se joue avec les mêmes doigts", () => {
  // Seule la hauteur de la 4e corde change : la main, elle, ne bouge pas.
  for (const chordType of CHORD_TYPES) {
    for (const root of ["C", "F", "G", "Bb", "E"]) {
      assert.deepEqual(
        shapesFor(LOW_G, root, chordType),
        shapesFor(UKULELE, root, chordType),
        `${root}${chordType.suffix}`,
      );
    }
  }
});

test("le baryton emprunte le doigté d'une quarte au-dessus", () => {
  // Ses cordes sonnent cinq demi-tons sous celles du ukulélé : un Do s'y joue
  // donc avec le doigté du Fa. Ce n'est pas une approximation — c'est la même
  // main, sur un instrument transposé.
  assert.equal(first(BARITONE, "C", "major"), first(UKULELE, "F", "major"));
  assert.equal(first(BARITONE, "C", "major"), "2010");
  assert.equal(first(BARITONE, "G", "major"), first(UKULELE, "C", "major"));
  assert.equal(first(BARITONE, "G", "major"), "0003");
});

test("le guitalélé emprunte le doigté d'une quarte en dessous", () => {
  // Ses cordes sonnent cinq demi-tons AU-DESSUS de la guitare : un Do s'y joue
  // avec le doigté du Sol.
  assert.equal(first(GUITALELE, "C", "major"), first(GUITAR, "G", "major"));
  assert.equal(first(GUITALELE, "C", "major"), "320003");
});

/**
 * Le test qui compte vraiment.
 *
 * Une erreur de signe sur la transposition donnerait des doigtés parfaitement
 * plausibles à l'œil — et faux à l'oreille. On vérifie donc, pour chaque
 * instrument, chaque fondamentale et chaque type d'accord, que les cordes qui
 * sonnent ne produisent QUE des notes de l'accord.
 */
test("tout doigté ne fait sonner que des notes de son accord", () => {
  for (const instrument of FRETTED) {
    const open = instrument.strings.map(pitch);

    for (const chordType of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        const attendues = new Set(
          chordNotes(root, chordType).map(pitchClass),
        );

        for (const shape of shapesFor(instrument, root, chordType)) {
          const entendues = shape.frets
            .map((fret, string) => (fret === MUTED ? null : (open[string] + fret) % 12))
            .filter((note): note is number => note !== null);

          for (const note of entendues) {
            assert.ok(
              attendues.has(note),
              `${instrument.id} : ${root}${chordType.suffix} = ${render(shape.frets)} fait sonner une note étrangère (hauteur ${note})`,
            );
          }
        }
      }
    }
  }
});

/**
 * Les quatre accords que la base ne sait pas jouer juste.
 *
 * Tous leurs doigtés faisaient sonner une note étrangère — ils ont donc été
 * écartés à la génération, et il ne reste rien. Quatre trous sur 936
 * combinaisons ; l'app dit « pas de doigté connu », ce qui vaut mieux que de
 * faire jouer un mensonge.
 *
 * Les trous se décalent avec la transposition : le Fa manquant du ukulélé
 * devient le Do du baryton, cinq demi-tons plus bas.
 */
const TROUS_CONNUS = new Set([
  "ukulele F 11",
  "ukulele B m(add9)",
  "ukulele-low-g F 11",
  "ukulele-low-g B m(add9)",
  "ukulele-baritone C 11",
  "ukulele-baritone Gb m(add9)",
  "guitar Db 11",
  "guitar E m(add9)",
  "guitalele Gb 11",
  "guitalele A m(add9)",
]);

test("la couverture est complète, aux quatre trous connus près", () => {
  // Ce filet a déjà rattrapé un jeu de données où la guitare nommait ses
  // altérations "Fsharp" là où le ukulélé écrivait "Gb" : deux fondamentales sur
  // douze n'avaient alors aucun accord. Et il fige aujourd'hui les seuls trous
  // légitimes, pour qu'aucun nouveau ne s'installe en silence.
  const trouves = new Set<string>();

  for (const instrument of FRETTED) {
    for (const chordType of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        if (shapesFor(instrument, root, chordType).length === 0) {
          trouves.add(`${instrument.id} ${root} ${chordType.suffix}`);
        }
      }
    }
  }

  assert.deepEqual(
    [...trouves].sort(),
    [...TROUS_CONNUS].sort(),
    "la liste des accords sans doigté a changé",
  );
});

test("un doigté tient sur les cordes de son instrument", () => {
  for (const instrument of FRETTED) {
    for (const chordType of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        for (const shape of shapesFor(instrument, root, chordType)) {
          assert.equal(
            shape.frets.length,
            instrument.strings.length,
            `${instrument.id} ${root}${chordType.suffix} = ${render(shape.frets)}`,
          );
          assert.ok(
            shape.frets.some((fret) => fret !== MUTED),
            `${instrument.id} ${root}${chordType.suffix} : tout est étouffé`,
          );
        }
      }
    }
  }
});

test("le piano n'a pas de doigté à consulter", () => {
  // Ses accords se déduisent de la théorie : le clavier n'interroge aucune base.
  const piano = instrumentById("piano");
  assert.equal(piano.kind, "keyboard");
  assert.deepEqual(shapesFor(piano, "C", type("major")), []);
});

test("une enharmonie retombe sur les mêmes doigts", () => {
  // Le Mi♯ de la sensible de Fa♯ majeur, c'est un Fa sous les doigts.
  assert.equal(first(UKULELE, "E#", "dim"), first(UKULELE, "F", "dim"));
  assert.equal(first(UKULELE, "Gb", "major"), first(UKULELE, "F#", "major"));
  assert.equal(first(UKULELE, "Cb", "major"), first(UKULELE, "B", "major"));
});

test("le barré de Si♭ majeur au ukulélé", () => {
  // 3211 : l'index couche sur la 1re case des cordes mi et la.
  const [shape] = shapesFor(UKULELE, "Bb", type("major"));
  assert.deepEqual(shape.barre, { fret: 1, from: 2, to: 3 });
  assert.equal(shape.baseFret, 1);
});

test("Sol majeur au ukulélé n'est pas barré", () => {
  // 0232 se joue à trois doigts. Une détection automatique le croyait barré
  // parce que deux cordes partagent la 2e case — mais rien ne les relie.
  const [shape] = shapesFor(UKULELE, "G", type("major"));
  assert.equal(render(shape.frets), "0232");
  assert.equal(shape.barre, undefined);
});

test("un accord sans corde pressée n'a ni barré ni case de départ décalée", () => {
  const [shape] = shapesFor(UKULELE, "A", type("min7"));
  assert.equal(render(shape.frets), "0000");
  assert.equal(shape.barre, undefined);
  assert.equal(shape.baseFret, 1);
});

test("un accord haut sur le manche décale la fenêtre du diagramme", () => {
  for (const instrument of FRETTED) {
    for (const chordType of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        for (const shape of shapesFor(instrument, root, chordType)) {
          const pressed = shape.frets.filter((fret) => fret > 0);
          if (pressed.length === 0) continue;
          assert.ok(
            Math.min(...pressed) >= shape.baseFret &&
              Math.max(...pressed) < shape.baseFret + FRET_COUNT,
            `${instrument.id} ${root}${chordType.suffix} = ${render(shape.frets)} hors fenêtre (base ${shape.baseFret})`,
          );
        }
      }
    }
  }
});

test("où tombe une note sur le manche", () => {
  // Le ukulélé est accordé sol do mi la. Un La se trouve donc : 2e case de la
  // corde de sol, nulle part sur le do (dans les cinq premières cases), 5e case
  // du mi, et à vide sur le la.
  assert.deepEqual(noteOnFretboard(UKULELE, "A").frets, [2, MUTED, 5, 0]);
  assert.deepEqual(noteOnFretboard(UKULELE, "C").frets, [5, 0, MUTED, 3]);
  // Une enharmonie donne les mêmes cases : c'est la même note sous les doigts.
  assert.deepEqual(
    noteOnFretboard(UKULELE, "E#").frets,
    noteOnFretboard(UKULELE, "F").frets,
  );
});

test("une note tombe au plus une fois par corde", () => {
  for (const instrument of FRETTED) {
    for (const note of ["C", "F#", "Bb", "E", "Ab"]) {
      const { frets } = noteOnFretboard(instrument, note);
      assert.equal(frets.length, instrument.strings.length);
      for (const fret of frets) {
        assert.ok(
          fret === MUTED || (fret >= 0 && fret <= FRET_COUNT),
          `${instrument.id}, ${note} : case ${fret} hors de la fenêtre`,
        );
      }
      assert.ok(
        frets.some((fret) => fret !== MUTED),
        `${instrument.id} : ${note} introuvable`,
      );
    }
  }
});

test("les accords d'une tonalité ont tous un doigté, triades comme septièmes", () => {
  for (const instrument of FRETTED) {
    for (const tonic of ["C", "G", "D", "F", "Bb", "F#", "Gb", "Db"]) {
      for (const size of [3, 4] as const) {
        for (const chord of diatonicChords(tonic, size)) {
          assert.ok(
            shapesFor(instrument, chord.root, chord.type).length > 0,
            `${instrument.id} : ${chord.symbol} (${tonic} majeur) sans doigté`,
          );
        }
      }
    }
  }
});
