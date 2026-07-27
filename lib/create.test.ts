import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MOVES,
  byMove,
  degreeOf,
  directionsFrom,
  parallelMinorKey,
  placeIn,
  type ChordRef,
} from "./create.ts";
import {
  CIRCLE,
  chordNotes,
  chordTypeById,
  diatonicChords,
  majorScale,
  pitchClass,
  type ChordSize,
  type Note,
} from "./theory.ts";

/**
 * Les quinze orthographes atteignables : les douze crans du cercle, plus les
 * trois du bas qui s'écrivent aussi autrement. Ce sont exactement celles que
 * `page.tsx` peut passer à la vue.
 */
const KEYS: Note[] = [
  ...CIRCLE.map((position) => position.major),
  ...CIRCLE.flatMap((position) =>
    position.enharmonic ? [position.enharmonic.major] : [],
  ),
];

const SIZES: ChordSize[] = [3, 4];

/** Tous les points de départ possibles : la grille vide, puis les sept degrés. */
function departures(key: Note, size: ChordSize): (ChordRef | null)[] {
  return [
    null,
    ...diatonicChords(key, size).map((chord) => ({
      root: chord.root,
      type: chord.type,
    })),
  ];
}

test("une direction est toujours une destination et une raison", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      for (const from of departures(key, size)) {
        const directions = directionsFrom(key, from, { size });
        assert.ok(
          directions.length > 0,
          `${key}, ${size} sons : aucune sortie`,
        );
        for (const direction of directions) {
          assert.ok(direction.what.length > 10, `${key} ${direction.symbol}`);
          assert.ok(direction.figure.length > 0, `${key} ${direction.symbol}`);
          assert.ok(
            MOVES.some((move) => move.id === direction.move),
            `mouvement inconnu : ${direction.move}`,
          );
        }
      }
    }
  }
});

test("un accord annoncé hors tonalité l'est vraiment — et réciproquement", () => {
  // C'est la promesse du fichier : une app de référence peut proposer un
  // emprunt, elle ne peut pas laisser croire qu'il est diatonique.
  for (const key of KEYS) {
    for (const size of SIZES) {
      for (const from of departures(key, size)) {
        for (const direction of directionsFrom(key, from, { size })) {
          assert.equal(
            degreeOf(key, direction) !== undefined,
            direction.diatonic,
            `${direction.symbol} en ${key} majeur, annoncé ${direction.diatonic ? "diatonique" : "hors tonalité"}`,
          );
        }
      }
    }
  }
});

test("le chiffrage d'une direction diatonique est celui de son degré", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      const chords = diatonicChords(key, size);
      for (const from of departures(key, size)) {
        for (const direction of directionsFrom(key, from, { size })) {
          if (!direction.diatonic) continue;
          assert.equal(direction.degree, degreeOf(key, direction));
          assert.equal(direction.figure, chords[direction.degree!].roman);
          assert.equal(direction.symbol, chords[direction.degree!].symbol);
        }
      }
    }
  }
});

test("aucune direction ne réclame de double altération", () => {
  // Le V du iii de fa♯ majeur s'écrit, à la lettre, Mi♯7 — et sa tierce sort en
  // sol double dièse. Personne ne l'écrit comme ça : on bascule sur Fa7.
  for (const key of KEYS) {
    for (const size of SIZES) {
      for (const from of departures(key, size)) {
        for (const direction of directionsFrom(key, from, { size })) {
          for (const note of chordNotes(direction.root, direction.type)) {
            assert.ok(
              note.length <= 2,
              `${key} majeur, ${direction.figure} : ${direction.symbol} donne ${note}`,
            );
          }
        }
      }
    }
  }
});

test("les dominantes secondaires tombent une quinte au-dessus de leur cible", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      const chords = diatonicChords(key, size);
      const dominants = directionsFrom(key, null, { size }).filter(
        (direction) => direction.move === "secondaire",
      );

      for (const dominant of dominants) {
        const target = chords.find(
          (chord) => chord.roman === dominant.figure.slice(2),
        );
        assert.ok(target, `cible introuvable pour ${dominant.figure}`);
        assert.equal(
          (pitchClass(dominant.root) - pitchClass(target.root) + 12) % 12,
          7,
          `${dominant.symbol} n'est pas le V de ${target.symbol} en ${key}`,
        );
        assert.equal(dominant.type.id, size === 4 ? "dom7" : "major");
      }
    }
  }
});

test("à trois sons, le V du IV est le I : on ne le propose pas", () => {
  const figures = (size: ChordSize) =>
    directionsFrom("C", null, { size })
      .filter((direction) => direction.move === "secondaire")
      .map((direction) => `${direction.symbol} ${direction.figure}`);

  // Do majeur serait le « V du IV », mais c'est d'abord la tonique : le
  // proposer comme un accord hors tonalité serait un mensonge.
  assert.deepEqual(figures(3), ["A V/ii", "B V/iii", "D V/V", "E V/vi"]);
  assert.deepEqual(figures(4), [
    "A7 V/ii",
    "B7 V/iii",
    "C7 V/IV",
    "D7 V/V",
    "E7 V/vi",
  ]);
});

test("le mineur parallèle est bien le mineur naturel de la tonique", () => {
  const NATURAL = [0, 2, 3, 5, 7, 8, 10];

  for (const key of KEYS) {
    const scale = majorScale(parallelMinorKey(key));
    assert.deepEqual(
      [...new Set(scale.map(pitchClass))].sort((a, b) => a - b),
      [...new Set(NATURAL.map((step) => (pitchClass(key) + step) % 12))].sort(
        (a, b) => a - b,
      ),
      `le mineur parallèle de ${key} sonne faux`,
    );
    // Le mineur parallèle de do♭ s'écrit, à la lettre, mi double bémol majeur.
    for (const note of scale) {
      assert.ok(
        note.length <= 2,
        `${key} → ${parallelMinorKey(key)} : ${note}`,
      );
    }
  }
});

test("les emprunts de do majeur", () => {
  const borrowed = (size: ChordSize) =>
    directionsFrom("C", null, { size })
      .filter((direction) => direction.move === "emprunt")
      .map((direction) => `${direction.symbol} ${direction.figure}`);

  assert.deepEqual(borrowed(3), ["Fm iv", "B♭ ♭VII", "A♭ ♭VI", "E♭ ♭III"]);
  assert.deepEqual(borrowed(4), [
    "Fm7 iv",
    "B♭7 ♭VII",
    "A♭maj7 ♭VI",
    "E♭maj7 ♭III",
  ]);
});

test("la suite attestée sort des progressions, la plus citée en tête", () => {
  const after = (roman: string, size: ChordSize = 3) => {
    const chord = diatonicChords("C", size).find(
      (candidate) => candidate.roman === roman,
    )!;
    return directionsFrom("C", { root: chord.root, type: chord.type }, { size })
      .filter((direction) => direction.move === "suite")
      .map((direction) => direction.figure);
  };

  // Le ii ne va qu'à un seul endroit dans les grilles connues : le V.
  assert.deepEqual(after("ii"), ["V"]);
  // Le V rentre quatre fois sur le I et deux fois sur le vi : le I passe devant.
  assert.deepEqual(after("V"), ["I", "vi"]);
  assert.ok(after("IV").includes("V"));
});

test("une dominante secondaire appelle sa cible", () => {
  const a7: ChordRef = { root: "A", type: chordTypeById("dom7") };
  const place = placeIn("C", a7);

  assert.equal(place.figure, "V/ii");
  assert.equal(place.diatonic, false);
  assert.equal(place.degree, undefined);
  assert.equal(place.next?.degree, 1);

  // Et c'est la première chose qu'on propose : il a été posé pour ça.
  const [first] = directionsFrom("C", a7, { size: 4 });
  assert.equal(first.symbol, "Dm7");
  assert.equal(first.move, "suite");
});

test("un emprunt se referme là où l'oreille l'attend", () => {
  const fm: ChordRef = { root: "F", type: chordTypeById("minor") };
  const place = placeIn("C", fm);
  assert.equal(place.figure, "iv");
  assert.equal(place.diatonic, false);
  assert.equal(place.next?.degree, 0);

  const bb: ChordRef = { root: "Bb", type: chordTypeById("major") };
  assert.equal(placeIn("C", bb).figure, "♭VII");
  assert.equal(placeIn("C", bb).next?.degree, 0);
});

test("placeIn retrouve le degré dans les quinze orthographes", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      diatonicChords(key, size).forEach((chord, degree) => {
        const place = placeIn(key, { root: chord.root, type: chord.type });
        assert.equal(place.degree, degree, `${chord.symbol} en ${key}`);
        assert.equal(place.figure, chord.roman);
        assert.equal(place.diatonic, true);
        assert.ok(place.what.length > 10);
      });
    }
  }
});

test("un accord sans rôle le dit, plutôt que d'inventer", () => {
  // Un sus n'empile pas des tierces : aucun degré ne le produit, et il n'est ni
  // une dominante secondaire ni un emprunt.
  const place = placeIn("C", { root: "D", type: chordTypeById("sus4") });
  assert.equal(place.figure, "");
  assert.equal(place.diatonic, false);
  assert.equal(place.next, undefined);
});

test("on ne propose jamais de rester sur place", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      for (const chord of diatonicChords(key, size)) {
        const from = { root: chord.root, type: chord.type };
        for (const direction of directionsFrom(key, from, { size })) {
          assert.ok(
            pitchClass(direction.root) !== pitchClass(chord.root) ||
              direction.type.id !== chord.type.id,
            `${chord.symbol} se propose lui-même en ${key}`,
          );
        }
      }
    }
  }
});

test("un accord n'est proposé qu'une fois", () => {
  for (const key of KEYS) {
    for (const size of SIZES) {
      for (const from of departures(key, size)) {
        const directions = directionsFrom(key, from, { size });
        const seen = directions.map(
          (direction) => `${pitchClass(direction.root)}:${direction.type.id}`,
        );
        assert.equal(new Set(seen).size, seen.length, `doublon en ${key}`);
      }
    }
  }
});

test("les familles sortent dans l'ordre, les vides en moins", () => {
  const groups = byMove(directionsFrom("C", null, { size: 4 }));
  // Sans accord de départ, il n'y a aucune suite à citer.
  assert.deepEqual(
    groups.map((group) => group.move.id),
    ["rentrer", "tendre", "eloigner", "secondaire", "emprunt"],
  );

  const chord = diatonicChords("C", 4)[1];
  const fromTwo = byMove(
    directionsFrom("C", { root: chord.root, type: chord.type }, { size: 4 }),
  );
  assert.equal(fromTwo[0].move.id, "suite");
  assert.ok(fromTwo.every((group) => group.directions.length > 0));
});
