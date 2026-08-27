import assert from "node:assert/strict";
import { test } from "node:test";

import { instrumentById, INSTRUMENTS } from "./instruments.ts";
import {
  FRET_COUNT,
  MAX_FRET,
  MUTED,
  lowestFret,
  noteOnFretboard,
  positionInHand,
  positionsOfNote,
  positionsOfPitch,
  shapesFor,
  shapesFrom,
} from "./shapes.ts";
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

/**
 * Ce que le petit diagramme ne pouvait pas dire.
 *
 * Une note ne se joue pas à un endroit du manche mais à quatre ou cinq, et la
 * fenêtre de cinq cases n'en montre qu'une partie. Tant que c'était la seule
 * réponse de l'app, elle laissait croire qu'il n'y en avait qu'une.
 */
test("toutes les cases où une note se trouve", () => {
  // Ukulélé sol do mi la. Le do est à vide sur la corde de do, en 3e case du
  // la, en 5e du sol, en 8e du mi — puis tout recommence une octave plus haut.
  assert.deepEqual(positionsOfNote(UKULELE, "C"), [
    { string: 1, fret: 0 },
    { string: 3, fret: 3 },
    { string: 0, fret: 5 },
    { string: 2, fret: 8 },
    { string: 1, fret: 12 },
    { string: 3, fret: 15 },
  ]);

  // Une hauteur précise, elle, ne tombe qu'une fois par corde : les octaves
  // disparaissent, et le do à vide de la corde de do n'est pas ce do-là.
  assert.deepEqual(positionsOfPitch(UKULELE, pitch("C5")), [
    { string: 3, fret: 3 },
    { string: 0, fret: 5 },
    { string: 2, fret: 8 },
    { string: 1, fret: 12 },
  ]);
});

test("les positions sortent dans l'ordre où la main les rencontre", () => {
  for (const instrument of FRETTED) {
    for (const note of ["C", "F#", "Bb", "E", "Ab"]) {
      const places = positionsOfNote(instrument, note);
      assert.ok(places.length > 0, `${instrument.id} : ${note} introuvable`);

      for (let index = 1; index < places.length; index++) {
        assert.ok(
          places[index - 1].fret <= places[index].fret,
          `${instrument.id} : les cases ne montent pas`,
        );
      }

      for (const place of places) {
        assert.ok(place.fret >= 0 && place.fret <= MAX_FRET);
        const open = pitch(instrument.strings[place.string]);
        assert.equal(
          (open + place.fret) % 12,
          pitchClass(note),
          `${instrument.id} : la case ${place.fret} ne donne pas ${note}`,
        );
      }
    }
  }
});

/**
 * Le diagramme et le manche entier ne peuvent pas se contredire.
 *
 * Le premier est une fenêtre sur le second : ce qu'il montre doit être
 * exactement ce que l'autre trouve dans les cinq premières cases, sans quoi
 * l'aperçu et son dépliant diraient deux choses différentes de la même note.
 */
test("le petit diagramme est la fenêtre du manche entier", () => {
  for (const instrument of FRETTED) {
    for (const note of ["C", "F#", "Bb", "E", "Ab"]) {
      const window = positionsOfNote(instrument, note, FRET_COUNT);
      const { frets } = noteOnFretboard(instrument, note);

      for (const place of window) {
        assert.equal(frets[place.string], place.fret);
      }
      frets.forEach((fret, string) => {
        if (fret === MUTED) {
          assert.ok(
            !window.some((place) => place.string === string),
            `${instrument.id} : ${note} muet sur une corde où il tombe`,
          );
        }
      });
    }
  }
});

test("la main choisit la case la plus basse à partir d'où elle se tient", () => {
  const places = positionsOfPitch(GUITAR, pitch("C4"));
  assert.deepEqual(
    places.map((place) => place.fret),
    [1, 5, 10, 15],
  );

  // Sans consigne : la plus basse, comme une main qui reste au sillet.
  assert.equal(positionInHand(places, 0)?.fret, 1);
  assert.equal(positionInHand(places, 5)?.fret, 5);
  assert.equal(positionInHand(places, 7)?.fret, 10);

  // Une position où la note n'existe pas ne la rend pas muette : on la reprend
  // là où elle est. Une tablature trouée serait pire qu'une note plus basse.
  assert.equal(positionInHand(places, 20)?.fret, 1);
  assert.equal(positionInHand([], 5), undefined);
});

test("une corde à vide reste prise, où que soit la main", () => {
  // Le do du ukulélé est à vide sur la corde de do : monter la main en 7e case
  // ne doit pas envoyer chercher en 12e ce qui ne coûte aucun doigt.
  const places = positionsOfPitch(UKULELE, pitch("C4"));
  assert.deepEqual(places, [{ string: 1, fret: 0 }]);
  assert.equal(positionInHand(places, 7)?.fret, 0);
});

/**
 * « Montre-le-moi plus haut ».
 *
 * Le même accord en haut du manche n'est pas le même accord à l'oreille : plus
 * serré, plus clair, il se pose sur une voix sans lui marcher dessus. L'app
 * montrait toujours le bas — pas par choix, par défaut.
 */
test("les doigtés se rangent à partir de la case demandée", () => {
  const shapes = shapesFor(GUITAR, "C", type("major"));
  // La base en donne quatre, du sillet à la 8e case.
  assert.deepEqual(shapes.map(lowestFret), [1, 3, 5, 8]);

  // Sans consigne, rien ne bouge : l'ordre de la base est celui de l'usage.
  assert.deepEqual(shapesFrom(shapes, 0), shapes);

  // À partir de la 5e : les deux du haut d'abord, les deux du bas ensuite —
  // et ces derniers en redescendant, le plus haut en tête.
  assert.deepEqual(shapesFrom(shapes, 5).map(lowestFret), [5, 8, 3, 1]);
  assert.deepEqual(shapesFrom(shapes, 8).map(lowestFret), [8, 5, 3, 1]);
});

test("une case qu'aucun doigté n'atteint rend le plus haut, pas le sillet", () => {
  const shapes = shapesFor(UKULELE, "C", type("major"));
  const highest = Math.max(...shapes.map(lowestFret));

  // Demander la douzième case sur un accord qui s'arrête plus bas doit donner
  // ce qu'il y a de plus haut : redescendre au sillet répondrait le contraire
  // de la question posée.
  assert.equal(lowestFret(shapesFrom(shapes, 12)[0]), highest);
  // Et rien ne disparaît : une carte vide serait pire qu'une carte trop basse.
  assert.equal(shapesFrom(shapes, 12).length, shapes.length);
});

test("un accord garde tous ses doigtés, et non les trois premiers", () => {
  // Le plafond de trois était le nombre d'à peu près : assez pour dire « il y
  // en a plusieurs », pas assez pour jouer ailleurs qu'en bas du manche.
  let most = 0;
  for (const instrument of FRETTED) {
    for (const root of ALL_ROOTS) {
      most = Math.max(most, shapesFor(instrument, root, type("major")).length);
    }
  }
  assert.ok(most > 3, `le plafond de trois doigtés tient encore (${most})`);
});
