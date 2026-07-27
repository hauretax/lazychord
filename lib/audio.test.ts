import assert from "node:assert/strict";
import { test } from "node:test";

import {
  A4_HZ,
  A4_PITCH,
  chordPitches,
  frequency,
  isMuted,
  playChord,
  playPitches,
  setMuted,
  shapePitches,
  startTone,
  stopAll,
  unlock,
} from "./audio.ts";
import { instrumentById, INSTRUMENTS } from "./instruments.ts";
import { shapesFor } from "./shapes.ts";
import {
  CHORD_TYPES,
  chordNotes,
  chordTypeById,
  pitch,
  pitchClass,
} from "./theory.ts";

const UKULELE = instrumentById("ukulele");
const GUITAR = instrumentById("guitar");
const PIANO = instrumentById("piano");

/** Les instruments à cordes : le piano ne consulte aucun doigté. */
const FRETTED = INSTRUMENTS.filter(
  (instrument) => instrument.kind === "fretted",
);

const ALL_ROOTS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

test("le la du diapason sonne à 440 hertz", () => {
  assert.equal(frequency(A4_PITCH), A4_HZ);
  // Une octave, c'est un rapport de deux : c'est toute la définition.
  assert.equal(frequency(A4_PITCH + 12), 880);
  assert.equal(frequency(A4_PITCH - 12), 220);
  // Le do central, la valeur qu'on croise dans tous les tableaux d'acoustique.
  assert.ok(Math.abs(frequency(60) - 261.63) < 0.01, `${frequency(60)}`);
});

test("un demi-ton est la racine douzième de deux", () => {
  for (let midi = 21; midi <= 108; midi++) {
    const ratio = frequency(midi + 1) / frequency(midi);
    assert.ok(
      Math.abs(ratio - 2 ** (1 / 12)) < 1e-12,
      `demi-ton faux à ${midi}`,
    );
  }
});

test("un accord posé en hauteurs garde ses notes", () => {
  for (const type of CHORD_TYPES) {
    for (const root of ALL_ROOTS) {
      const pitches = chordPitches(root, type);
      assert.deepEqual(
        pitches.map((midi) => midi % 12),
        chordNotes(root, type).map(pitchClass),
        `${root}${type.suffix}`,
      );
    }
  }
});

test("un accord posé en hauteurs monte, et reste dans un registre qui sonne", () => {
  for (const type of CHORD_TYPES) {
    for (const root of ALL_ROOTS) {
      const pitches = chordPitches(root, type);

      // Empilé, jamais renversé : l'ordre des intervalles est l'ordre des sons.
      for (let i = 1; i < pitches.length; i++) {
        assert.ok(
          pitches[i] > pitches[i - 1],
          `${root}${type.suffix} redescend : ${pitches.join(" ")}`,
        );
      }

      // Do2 au plus bas, et rien au-dessus de do6 : en dessous les septièmes
      // grondent, au-dessus les accords sifflent.
      assert.ok(pitches[0] >= 48, `${root}${type.suffix} : basse trop grave`);
      assert.ok(
        pitches[pitches.length - 1] <= 84,
        `${root}${type.suffix} : sommet trop aigu`,
      );
    }
  }
});

test("un doigté sonne corde par corde, dans l'ordre du manche", () => {
  // Do au ukulélé, 0003 : les trois cordes à vide, puis le la à la 3e case.
  // L'ordre est celui du diagramme, pas celui des hauteurs — le sol aigu passe
  // devant le do, et c'est tout le timbre de l'instrument.
  assert.deepEqual(shapePitches(UKULELE, [0, 0, 0, 3]), [
    pitch("G4"),
    pitch("C4"),
    pitch("E4"),
    pitch("A4") + 3,
  ]);

  // Do à la guitare, x32010 : la corde de mi grave est étouffée, il ne reste
  // que cinq sons pour six cordes.
  const guitar = shapePitches(GUITAR, [-1, 3, 2, 0, 1, 0]);
  assert.equal(guitar.length, 5);
  assert.deepEqual(guitar, [
    pitch("A2") + 3,
    pitch("D3") + 2,
    pitch("G3"),
    pitch("B3") + 1,
    pitch("E4"),
  ]);
});

test("une corde à vide sonne la corde, et la case l'y ajoute", () => {
  for (const instrument of FRETTED) {
    const open = instrument.strings.map(pitch);
    assert.deepEqual(
      shapePitches(
        instrument,
        instrument.strings.map(() => 0),
      ),
      open,
    );
    assert.deepEqual(
      shapePitches(
        instrument,
        instrument.strings.map(() => 5),
      ),
      open.map((midi) => midi + 5),
    );
    // Tout étouffé : rien ne sonne, et surtout pas une exception.
    assert.deepEqual(
      shapePitches(
        instrument,
        instrument.strings.map(() => -1),
      ),
      [],
    );
  }
});

/**
 * Le test qui compte vraiment.
 *
 * `shapes.test.ts` vérifie que la *grille* est juste ; celui-ci vérifie que ce
 * qu'on en tire pour le haut-parleur l'est aussi. Une erreur d'index entre les
 * cordes et les cases donnerait un accord parfaitement plausible à l'œil et
 * faux à l'oreille — et c'est justement ce qu'on ne peut pas voir.
 */
test("le doigté qu'on joue est bien l'accord qu'il annonce", () => {
  for (const instrument of FRETTED) {
    for (const type of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        const [shape] = shapesFor(instrument, root, type);
        if (!shape) continue;

        const attendues = new Set(chordNotes(root, type).map(pitchClass));

        for (const midi of shapePitches(instrument, shape.frets)) {
          assert.ok(
            attendues.has(((midi % 12) + 12) % 12),
            `${instrument.id} : ${root}${type.suffix} fait sonner la hauteur ${midi % 12}, étrangère à l'accord`,
          );
        }
      }
    }
  }
});

test("un doigté fait sonner autant de cordes qu'il en laisse libres", () => {
  for (const instrument of FRETTED) {
    for (const type of CHORD_TYPES) {
      for (const root of ALL_ROOTS) {
        for (const shape of shapesFor(instrument, root, type)) {
          const sonnantes = shape.frets.filter((fret) => fret !== -1).length;
          assert.equal(
            shapePitches(instrument, shape.frets).length,
            sonnantes,
            `${instrument.id} ${root}${type.suffix}`,
          );
        }
      }
    }
  }
});

/**
 * Le module s'importe et s'appelle sous Node, sans `window`.
 *
 * C'est ce qui permet à ce fichier d'exister — mais surtout, c'est la même
 * garantie qui fait tenir le rendu serveur de Next : le module est évalué là où
 * il n'y a ni `AudioContext`, ni `localStorage`. Il ne doit rien tenter, et
 * rien casser.
 */
test("sans navigateur, le son ne fait rien et ne lève rien", () => {
  assert.equal(isMuted(), false);

  assert.doesNotThrow(() => unlock());
  assert.doesNotThrow(() => playPitches([60, 64, 67]));
  assert.doesNotThrow(() => playPitches([]));
  assert.doesNotThrow(() => playChord(GUITAR, "C", chordTypeById("major")));
  assert.doesNotThrow(() => playChord(PIANO, "F#", chordTypeById("maj7")));
  // Un accord sans le moindre doigté valide : il doit retomber sur la théorie,
  // pas se plaindre.
  assert.doesNotThrow(() => playChord(GUITAR, "Db", chordTypeById("11")));
  assert.doesNotThrow(() => startTone(69)());
  assert.doesNotThrow(() => stopAll());
});

test("couper le son se retient, même sans stockage", () => {
  assert.doesNotThrow(() => setMuted(true));
  assert.equal(isMuted(), true);
  setMuted(false);
  assert.equal(isMuted(), false);
});
