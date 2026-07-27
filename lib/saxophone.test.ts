import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ALTO_TRANSPOSE,
  KEY_ORDER,
  MAIN_KEYS,
  SAXOPHONES,
  SAX_KEYS,
  WRITTEN_RANGE,
  arpeggio,
  concertNoteFor,
  concertRange,
  concertSpelling,
  describeFingering,
  describeKeys,
  fingeringsFor,
  inWrittenRange,
  saxophoneFor,
  writtenNoteFor,
  writtenNotesFor,
  writtenSpelling,
  type SaxKey,
} from "./saxophone.ts";
import {
  CHORD_TYPES,
  chordNotes,
  pitch,
  pitchClass,
  type Note,
} from "./theory.ts";

const TENOR_TRANSPOSE = 14;

/** Les douze fondamentales, dans l'orthographe qu'on lit sur une grille. */
const ROOTS: Note[] = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

/** Toutes les hauteurs écrites de la tessiture, du grave à l'aigu. */
function writtenPitches(): number[] {
  const lowest = pitch(WRITTEN_RANGE.lowest);
  const highest = pitch(WRITTEN_RANGE.highest);
  return Array.from({ length: highest - lowest + 1 }, (_, i) => lowest + i);
}

/** Le nom d'une note écrite, à partir de sa hauteur — orthographe indifférente. */
const CHROMATIC = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

function nameAt(p: number): Note {
  return CHROMATIC[p % 12] + (Math.floor(p / 12) - 1);
}

// -------------------------------------------------------- La transposition

test("l'alto transpose de neuf demi-tons vers le haut", () => {
  assert.equal(ALTO_TRANSPOSE, 9);
  // Le service que rend l'app : « ré majeur » se lit « si majeur ».
  assert.equal(writtenSpelling("D", ALTO_TRANSPOSE), "B");
  assert.equal(writtenSpelling("C", ALTO_TRANSPOSE), "A");
});

test("la transposition garde la bonne lettre, jamais l'enharmonie", () => {
  const expected: [Note, Note][] = [
    ["C", "A"],
    ["Db", "Bb"],
    ["D", "B"],
    ["Eb", "C"],
    ["E", "C#"],
    ["F", "D"],
    ["Gb", "Eb"],
    ["G", "E"],
    ["Ab", "F"],
    ["A", "F#"],
    ["Bb", "G"],
    ["B", "G#"],
  ];
  for (const [concert, written] of expected) {
    assert.equal(
      writtenSpelling(concert, ALTO_TRANSPOSE),
      written,
      `${concert} réel s'écrit ${written}`,
    );
  }
  // Le piège : un ré♭ réel s'écrit si♭, pas la♯ — même hauteur, autre lettre.
  assert.notEqual(writtenSpelling("Db", ALTO_TRANSPOSE), "A#");
});

test("l'orthographe côté dièses suit la même règle", () => {
  assert.equal(writtenSpelling("C#", ALTO_TRANSPOSE), "A#");
  assert.equal(writtenSpelling("F#", ALTO_TRANSPOSE), "D#");
  assert.equal(writtenSpelling("G#", ALTO_TRANSPOSE), "E#");
  assert.equal(writtenSpelling("Cb", ALTO_TRANSPOSE), "Ab");
});

test("le trajet inverse ramène exactement à la note de départ", () => {
  const notes: Note[] = [
    "C",
    "C#",
    "Db",
    "D",
    "D#",
    "Eb",
    "E",
    "F",
    "F#",
    "Gb",
    "G",
    "G#",
    "Ab",
    "A",
    "A#",
    "Bb",
    "B",
  ];
  for (const sax of SAXOPHONES) {
    for (const note of notes) {
      const written = writtenSpelling(note, sax.transpose);
      assert.equal(
        concertSpelling(written, sax.transpose),
        note,
        `${note} au saxophone ${sax.name}`,
      );
    }
  }
});

test("chaque saxophone transpose selon sa tonalité", () => {
  // Le ténor en si♭ : un do écrit sonne un si♭, donc un do réel s'écrit ré.
  assert.equal(writtenSpelling("C", TENOR_TRANSPOSE), "D");
  assert.equal(writtenSpelling("Db", TENOR_TRANSPOSE), "Eb");
  // Alto et baryton sont tous deux en mi♭ : ils lisent exactement la même note.
  assert.equal(
    writtenSpelling("Db", ALTO_TRANSPOSE),
    writtenSpelling("Db", 21),
  );
  assert.equal(saxophoneFor(ALTO_TRANSPOSE)?.id, "alto");
  assert.equal(saxophoneFor(7), undefined);
});

test("la transposition octaviée tombe sur la bonne hauteur", () => {
  // Un si écrit sonne le ré central sur un alto.
  assert.equal(concertNoteFor("B4", ALTO_TRANSPOSE), "D4");
  assert.equal(pitch(concertNoteFor("B4", ALTO_TRANSPOSE)), pitch("B4") - 9);
  assert.equal(writtenNoteFor("Db3", ALTO_TRANSPOSE), "Bb3");

  for (const p of writtenPitches()) {
    const written = nameAt(p);
    const concert = concertNoteFor(written, ALTO_TRANSPOSE);
    assert.equal(pitch(concert), p - ALTO_TRANSPOSE, `${written} réel`);
    assert.equal(pitch(writtenNoteFor(concert, ALTO_TRANSPOSE)), p);
  }
});

test("la tessiture réelle de l'alto va du ré♭ grave au la aigu", () => {
  assert.deepEqual(concertRange(ALTO_TRANSPOSE), {
    lowest: "Db3",
    highest: "A5",
  });
});

// ----------------------------------------------------------- La tessiture

test("toute la tessiture écrite a un doigté, et rien au-delà", () => {
  for (const p of writtenPitches()) {
    const written = nameAt(p);
    assert.ok(
      fingeringsFor(written).length > 0,
      `${written} devrait avoir un doigté`,
    );
    assert.ok(inWrittenRange(written));
  }

  for (const outside of ["A3", "G#3", "F3", "G6", "G#6", "A6", "C7"]) {
    assert.deepEqual(fingeringsFor(outside), [], `${outside} est hors jeu`);
    assert.equal(inWrittenRange(outside), false);
  }
});

test("la tessiture compte trente-trois notes, du si♭3 au fa♯6", () => {
  assert.equal(WRITTEN_RANGE.lowest, "Bb3");
  assert.equal(WRITTEN_RANGE.highest, "F#6");
  assert.equal(writtenPitches().length, 33);
});

test("le doigté suit la hauteur, pas l'orthographe", () => {
  // Un ré♯ et un mi♭ se jouent du même doigt, mais chacun garde son nom.
  const sharp = fingeringsFor("D#5");
  const flat = fingeringsFor("Eb5");
  assert.deepEqual(
    sharp.map((f) => f.keys),
    flat.map((f) => f.keys),
  );
  assert.equal(sharp[0].written, "D#5");
  assert.equal(flat[0].written, "Eb5");
  // Un do♭ appartient à l'octave écrite mais sonne le si d'en dessous.
  assert.deepEqual(fingeringsFor("Cb5")[0].keys, fingeringsFor("B4")[0].keys);
});

// -------------------------------------------------- La logique des doigtés

/** Les six trous principaux enfoncés par un doigté. */
function mainKeys(written: Note): Set<SaxKey> {
  const keys = fingeringsFor(written)[0].keys;
  return new Set(MAIN_KEYS.filter((key) => keys.includes(key)));
}

test("ajouter un doigt ferme un trou et baisse la note", () => {
  // La portion diatonique du grave : chaque note plus aiguë emploie exactement
  // les doigts de la précédente, moins un. C'est la mécanique physique de
  // l'instrument, et c'est le test qui rattrape une erreur de saisie.
  const ladder: Note[] = ["D4", "E4", "F4", "G4", "A4", "B4", "C#5"];

  for (let i = 1; i < ladder.length; i++) {
    const lower = mainKeys(ladder[i - 1]);
    const higher = mainKeys(ladder[i]);
    assert.ok(
      higher.size < lower.size,
      `${ladder[i]} devrait employer moins de doigts que ${ladder[i - 1]}`,
    );
    for (const key of higher) {
      assert.ok(
        lower.has(key),
        `${ladder[i]} emploie ${key}, que ${ladder[i - 1]} n'a pas`,
      );
    }
  }
  assert.equal(mainKeys("D4").size, 6);
  assert.equal(mainKeys("C#5").size, 0);
});

test("le do est la seule note qui sorte de l'échelle", () => {
  // Le do se prend du majeur gauche seul, alors que le si juste en dessous se
  // prend de l'index : c'est l'exception que tout saxophoniste connaît, et la
  // raison pour laquelle le do n'entre pas dans l'échelle du test précédent.
  assert.deepEqual([...mainKeys("C5")], ["left2"]);
  assert.deepEqual([...mainKeys("B4")], ["left1"]);
});

test("le nombre de doigts ne remonte jamais quand la note monte", () => {
  let previous = 7;
  for (let p = pitch("D4"); p <= pitch("C#5"); p++) {
    const count = mainKeys(nameAt(p)).size;
    assert.ok(
      count <= previous,
      `${nameAt(p)} emploie plus de doigts que la note d'en dessous`,
    );
    previous = count;
  }
});

test("les quatre notes les plus graves tiennent la clé de do grave", () => {
  for (const written of ["Bb3", "B3", "C4", "C#4"]) {
    const keys = fingeringsFor(written)[0].keys;
    assert.equal(mainKeys(written).size, 6, `${written} : tous les doigts`);
    assert.ok(keys.includes("tableC"), `${written} : la clé de do grave`);
  }
  // Et chacune ajoute sa propre spatule, sauf le do qui n'en a pas besoin.
  assert.ok(fingeringsFor("Bb3")[0].keys.includes("tableBb"));
  assert.ok(fingeringsFor("B3")[0].keys.includes("tableB"));
  assert.ok(fingeringsFor("C#4")[0].keys.includes("tableCsharp"));
  assert.equal(fingeringsFor("C4")[0].keys.length, 7);
});

test("le fa♯ se prend à la fourche, et de côté en chromatique", () => {
  const [fork, side] = fingeringsFor("F#4");
  assert.deepEqual(fork.keys, ["left1", "left2", "left3", "right2"]);
  assert.equal(fork.name, undefined);
  assert.equal(side.name, "fa♯ de côté");
  assert.ok(side.keys.includes("sideFsharp"));
  // Le fa de côté, c'est le fa auquel on ajoute une clé : rien d'autre ne bouge.
  const f = fingeringsFor("F4")[0].keys;
  assert.deepEqual(
    side.keys.filter((key) => key !== "sideFsharp"),
    f,
  );
});

test("le si♭ a ses trois doigtés, nommés", () => {
  const names = fingeringsFor("Bb4").map((f) => f.name);
  assert.deepEqual(names, [undefined, "si♭ bis", "si♭ un et un"]);
  // Le bis se prend du seul index gauche, qui roule d'une clé à l'autre.
  assert.deepEqual(fingeringsFor("Bb4")[1].keys, ["left1", "bis"]);
});

// ------------------------------------------------------------- Les octaves

test("au-dessus du ré médium, c'est le doigté du grave plus la clé d'octave", () => {
  for (let p = pitch("D5"); p <= pitch("C#6"); p++) {
    const high = fingeringsFor(nameAt(p));
    const low = fingeringsFor(nameAt(p - 12));

    assert.equal(high.length, low.length, `${nameAt(p)} : autant de doigtés`);
    high.forEach((fingering, index) => {
      assert.ok(
        fingering.keys.includes("octave"),
        `${nameAt(p)} : la clé d'octave`,
      );
      assert.deepEqual(
        fingering.keys.filter((key) => key !== "octave"),
        low[index].keys,
        `${nameAt(p)} : le doigté de ${nameAt(p - 12)}`,
      );
      assert.equal(fingering.name, low[index].name);
    });
  }
});

test("le grave ignore la clé d'octave, l'aigu ne s'en passe jamais", () => {
  for (let p = pitch("Bb3"); p <= pitch("C#5"); p++) {
    for (const fingering of fingeringsFor(nameAt(p))) {
      assert.ok(
        !fingering.keys.includes("octave"),
        `${nameAt(p)} ne doit pas octavier`,
      );
    }
  }
  for (let p = pitch("D5"); p <= pitch("F#6"); p++) {
    for (const fingering of fingeringsFor(nameAt(p))) {
      assert.ok(
        fingering.keys.includes("octave"),
        `${nameAt(p)} doit octavier`,
      );
    }
  }
});

test("les clés de paume s'empilent du ré au fa♯ aigus", () => {
  const palm = (written: Note) => new Set(fingeringsFor(written)[0].keys);
  assert.deepEqual([...palm("D6")], ["octave", "palmD"]);
  for (const [lower, higher] of [
    ["D6", "Eb6"],
    ["Eb6", "E6"],
    ["E6", "F6"],
    ["F6", "F#6"],
  ] as [Note, Note][]) {
    for (const key of palm(lower)) {
      assert.ok(
        palm(higher).has(key),
        `${higher} devrait garder ${key} de ${lower}`,
      );
    }
    assert.ok(palm(higher).size > palm(lower).size);
  }
});

test("le suraigu n'est pas montré", () => {
  // Au-delà du fa♯6, les doigtés dépendent de l'instrument, du bec et du
  // joueur : il n'existe pas de table fiable, donc on ne montre rien.
  assert.deepEqual(fingeringsFor("G6"), []);
});

// ---------------------------------------------------- Les notes jouables

test("writtenNotesFor reste dans la tessiture et monte", () => {
  for (const concert of ["C", "Db", "F#", "B", "Eb"]) {
    const notes = writtenNotesFor(concert, ALTO_TRANSPOSE);
    assert.ok(notes.length >= 2, `${concert} : au moins deux octaves`);

    let previous = 0;
    for (const note of notes) {
      assert.ok(inWrittenRange(note), `${note} hors tessiture`);
      assert.ok(pitch(note) > previous, `${notes.join(" ")} doit monter`);
      previous = pitch(note);
      assert.equal(
        pitch(note) % 12,
        (pitchClass(concert) + ALTO_TRANSPOSE) % 12,
        `${note} doit faire sonner ${concert}`,
      );
      assert.ok(fingeringsFor(note).length > 0);
    }
  }
});

test("writtenNotesFor orthographie comme la transposition l'exige", () => {
  assert.deepEqual(writtenNotesFor("Db", ALTO_TRANSPOSE), [
    "Bb3",
    "Bb4",
    "Bb5",
  ]);
  assert.deepEqual(writtenNotesFor("D", ALTO_TRANSPOSE), ["B3", "B4", "B5"]);
  assert.deepEqual(writtenNotesFor("A", ALTO_TRANSPOSE), ["F#4", "F#5", "F#6"]);
});

test("les douze hauteurs réelles tombent toutes dans la tessiture", () => {
  for (let semitone = 0; semitone < 12; semitone++) {
    const concert = CHROMATIC[semitone];
    assert.ok(
      writtenNotesFor(concert, ALTO_TRANSPOSE).length >= 2,
      `${concert} devrait se jouer`,
    );
  }
});

// ----------------------------------------------------------------- L'arpège

test("un accord s'arpège en montant, sans sortir de la tessiture", () => {
  const steps = arpeggio(["D", "F#", "A", "C#"], ALTO_TRANSPOSE);
  assert.deepEqual(
    steps.map((step) => step.written),
    ["B4", "D#5", "F#5", "A#5"],
  );
  assert.deepEqual(
    steps.map((step) => step.concert),
    ["D4", "F#4", "A4", "C#5"],
  );
  for (const step of steps) {
    assert.ok(step.fingerings.length > 0);
    assert.ok(step.written !== undefined && inWrittenRange(step.written));
  }
});

test("l'arpège redescend d'une octave plutôt que de sortir par le haut", () => {
  // Une treizième couvre vingt et un demi-tons : partie trop haut, elle dépasse.
  const steps = arpeggio(["C", "E", "G", "Bb", "D", "A"], ALTO_TRANSPOSE);
  let previous = 0;
  for (const step of steps) {
    assert.ok(step.written !== undefined, `${step.note} devrait tenir`);
    assert.ok(inWrittenRange(step.written!));
    assert.ok(pitch(step.written!) > previous);
    previous = pitch(step.written!);
  }
});

/*
 * Le test qui a rattrapé le défaut : la descente se faisait par bonds de douze
 * demi-tons et s'arrêtait dès qu'il n'en restait plus douze avant la note la
 * plus grave. Un Si majeur 13 tombait dans ce trou — il tient pourtant tout
 * entier dans la tessiture, une octave sous le point de départ. L'app le
 * déclarait injouable, ce qui est la pire chose qu'un outil de référence puisse
 * dire : un doigté manquant se cherche ailleurs, un doigté nié ne se cherche
 * plus.
 */
test("aucun accord n'est déclaré injouable s'il tient dans la tessiture", () => {
  // Vingt et un demi-tons du grave à l'aigu : le plus large que l'app connaisse,
  // et pourtant très en deçà des trente-trois de l'instrument.
  const widest = CHORD_TYPES.filter((type) => type.intervals.length === 6);

  for (const root of ROOTS) {
    for (const type of widest) {
      const steps = arpeggio(chordNotes(root, type), ALTO_TRANSPOSE);
      let previous = 0;

      for (const step of steps) {
        assert.ok(
          step.written !== undefined,
          `${root}${type.suffix} : ${step.note} déclaré hors tessiture, alors que l'accord y tient`,
        );
        assert.ok(inWrittenRange(step.written!));
        // Un arpège monte : une note qui redescend trahit un placement rendu
        // note par note plutôt que d'un seul tenant.
        assert.ok(
          pitch(step.written!) > previous,
          `${root}${type.suffix} : l'arpège redescend sur ${step.note}`,
        );
        previous = pitch(step.written!);
      }
    }
  }
});

test("l'arpège part de l'octave demandée", () => {
  const low = arpeggio(["F", "A", "C"], ALTO_TRANSPOSE, "F3");
  assert.deepEqual(
    low.map((step) => step.concert),
    ["F3", "A3", "C4"],
  );
  // Une octave demandée sous la tessiture ne s'invente pas : le do grave réel
  // du piano n'existe pas sur un alto, qui s'arrête au ré♭. On remonte au
  // premier endroit où la note se joue vraiment.
  assert.deepEqual(
    arpeggio(["C"], ALTO_TRANSPOSE, "C3").map((step) => step.concert),
    ["C4"],
  );
  // Sans octave, la note ne dit rien du registre : on garde le défaut.
  assert.deepEqual(
    arpeggio(["C"], ALTO_TRANSPOSE, "C").map((step) => step.written),
    arpeggio(["C"], ALTO_TRANSPOSE).map((step) => step.written),
  );
});

// -------------------------------------------------------- Ce qui se dit

test("chaque clé employée a un nom", () => {
  assert.deepEqual([...new Set(KEY_ORDER)], KEY_ORDER);
  for (const p of writtenPitches()) {
    for (const fingering of fingeringsFor(nameAt(p))) {
      for (const key of fingering.keys) {
        assert.ok(SAX_KEYS[key], `${key} n'a pas de nom`);
        assert.ok(KEY_ORDER.includes(key), `${key} n'a pas de place`);
      }
    }
  }
});

test("les clés s'énoncent toujours dans l'ordre du tube", () => {
  for (const p of writtenPitches()) {
    for (const fingering of fingeringsFor(nameAt(p))) {
      const ranks = fingering.keys.map((key) => KEY_ORDER.indexOf(key));
      assert.deepEqual(
        ranks,
        [...ranks].sort((a, b) => a - b),
        `${nameAt(p)} : clés en désordre`,
      );
    }
  }
});

test("un doigté s'annonce avec ses deux hauteurs", () => {
  const [fingering] = fingeringsFor("B4");
  assert.equal(
    describeFingering(fingering, ALTO_TRANSPOSE),
    "Si écrit, ré réel : index gauche",
  );
  assert.equal(describeKeys([]), "aucune clé, tous les trous ouverts");
  assert.equal(
    describeKeys(["right1", "octave", "left1"]),
    "clé d'octave, index gauche, index droit",
  );
});
