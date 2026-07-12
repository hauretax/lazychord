import assert from "node:assert/strict";
import { test } from "node:test";

import { instrumentById, INSTRUMENTS } from "./instruments.ts";
import { FRET_COUNT, MUTED, noteOnFretboard, shapesFor } from "./shapes.ts";
import { CHORD_TYPES, diatonicChords, type ChordType } from "./theory.ts";

const UKULELE = instrumentById("ukulele");
const LOW_G = instrumentById("ukulele-low-g");
const GUITAR = instrumentById("guitar");

function type(id: string): ChordType {
  const found = CHORD_TYPES.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Type inconnu : ${id}`);
  return found;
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
  assert.equal(first(UKULELE, "G", "dom7"), "0212");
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
  for (const instrument of INSTRUMENTS) {
    for (const chordType of CHORD_TYPES) {
      for (const root of ["C", "D", "E", "F", "G", "A", "B"]) {
        for (const shape of shapesFor(instrument, root, chordType)) {
          const pressed = shape.frets.filter((fret) => fret > 0);
          if (pressed.length === 0) continue;
          const highest = Math.max(...pressed);
          const lowest = Math.min(...pressed);
          // Toutes les cases pressées doivent tenir dans la fenêtre affichée.
          assert.ok(
            lowest >= shape.baseFret &&
              highest < shape.baseFret + 5 + (shape.baseFret === 1 ? 0 : 0),
            `${instrument.id} ${root}${chordType.suffix} = ${render(shape.frets)} hors fenêtre (base ${shape.baseFret})`,
          );
        }
      }
    }
  }
});

test("les accords d'une tonalité ont tous un doigté, triades comme septièmes", () => {
  for (const instrument of INSTRUMENTS) {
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
  // La fenêtre du diagramme couvre six demi-tons : une hauteur donnée ne peut
  // pas s'y présenter deux fois sur la même corde.
  for (const instrument of INSTRUMENTS) {
    for (const note of ["C", "F#", "Bb", "E", "Ab"]) {
      const { frets } = noteOnFretboard(instrument, note);
      assert.equal(frets.length, instrument.strings.length);
      for (const fret of frets) {
        assert.ok(
          fret === MUTED || (fret >= 0 && fret <= FRET_COUNT),
          `${instrument.id}, ${note} : case ${fret} hors de la fenêtre`,
        );
      }
      // Et elle sonne forcément quelque part sur un manche complet.
      assert.ok(
        frets.some((fret) => fret !== MUTED),
        `${instrument.id} : ${note} introuvable`,
      );
    }
  }
});

const ALL_ROOTS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

test("les douze fondamentales sont couvertes, pour chaque type", () => {
  // Un premier jeu de données nommait les altérations de la guitare "Fsharp" et
  // celles du ukulélé "Gb" : les recherches tombaient dans le vide et deux
  // fondamentales sur douze n'avaient aucun accord. D'où ce filet.
  for (const instrument of INSTRUMENTS) {
    for (const chordType of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        assert.ok(
          shapesFor(instrument, root, chordType).length > 0,
          `${instrument.id} : ${root}${chordType.suffix} sans doigté`,
        );
      }
    }
  }
});

test("un doigté tient sur les cordes de son instrument", () => {
  for (const instrument of INSTRUMENTS) {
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
