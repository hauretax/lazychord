import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CHORD_TYPES,
  CIRCLE,
  SCALES,
  chordDegrees,
  chordNotes,
  chordTypeById,
  circleIndexOf,
  describeSignature,
  diatonicChords,
  fifthsIndex,
  frenchName,
  keySignature,
  keysContaining,
  majorScale,
  noteFromFifths,
  parentKeyOf,
  scaleById,
  scaleDegrees,
  scaleFormula,
  scaleNotes,
  scaleTonic,
  scalesFor,
  pitchClass,
  signatureLetters,
} from "./theory.ts";

test("l'index de quinte place les notes sur le cercle", () => {
  assert.equal(fifthsIndex("C"), 0);
  assert.equal(fifthsIndex("G"), 1);
  assert.equal(fifthsIndex("F"), -1);
  assert.equal(fifthsIndex("F#"), 6);
  assert.equal(fifthsIndex("Db"), -5);
  assert.equal(fifthsIndex("C#"), 7);
});

test("noteFromFifths est l'inverse de fifthsIndex", () => {
  for (let fifths = -7; fifths <= 7; fifths++) {
    assert.equal(fifthsIndex(noteFromFifths(fifths)), fifths);
  }
});

test("les enharmonies ont la même hauteur", () => {
  assert.equal(pitchClass("F#"), pitchClass("Gb"));
  assert.equal(pitchClass("E#"), pitchClass("F"));
  assert.equal(pitchClass("Cb"), pitchClass("B"));
});

test("l'armure compte les dièses et les bémols", () => {
  assert.equal(keySignature("C"), 0);
  assert.equal(keySignature("G"), 1);
  assert.equal(keySignature("B"), 5);
  assert.equal(keySignature("F#"), 6);
  assert.equal(keySignature("F"), -1);
  assert.equal(keySignature("Db"), -5);
  assert.equal(keySignature("Gb"), -6);
});

test("les altérations apparaissent dans le bon ordre", () => {
  assert.deepEqual(signatureLetters("D"), ["F", "C"]);
  assert.deepEqual(signatureLetters("F#"), ["F", "C", "G", "D", "A", "E"]);
  assert.deepEqual(signatureLetters("Eb"), ["B", "E", "A"]);
  assert.deepEqual(signatureLetters("C"), []);
});

test("les gammes majeures sont correctement orthographiées", () => {
  assert.deepEqual(majorScale("C"), ["C", "D", "E", "F", "G", "A", "B"]);
  assert.deepEqual(majorScale("G"), ["G", "A", "B", "C", "D", "E", "F#"]);
  assert.deepEqual(majorScale("D"), ["D", "E", "F#", "G", "A", "B", "C#"]);
  // Le Mi♯ est le vrai test : c'est un Fa au clavier, mais la lettre F est
  // déjà prise par la tonique, donc la septième doit s'écrire E♯.
  assert.deepEqual(majorScale("F#"), ["F#", "G#", "A#", "B", "C#", "D#", "E#"]);
  assert.deepEqual(majorScale("Db"), ["Db", "Eb", "F", "Gb", "Ab", "Bb", "C"]);
  assert.deepEqual(majorScale("F"), ["F", "G", "A", "Bb", "C", "D", "E"]);
});

test("chaque gamme majeure utilise les sept lettres une fois", () => {
  for (const position of CIRCLE) {
    const letters = majorScale(position.major).map((note) => note[0]);
    assert.equal(new Set(letters).size, 7, `doublon dans ${position.major}`);
  }
});

test("chaque gamme majeure suit le motif ton-ton-demi-ton", () => {
  const expected = [2, 2, 1, 2, 2, 2];
  for (const position of CIRCLE) {
    const scale = majorScale(position.major);
    const steps = scale
      .slice(1)
      .map((note, i) => (pitchClass(note) - pitchClass(scale[i]) + 12) % 12);
    assert.deepEqual(steps, expected, `motif faux pour ${position.major}`);
  }
});

test("les accords diatoniques de Do majeur", () => {
  const chords = diatonicChords("C");
  assert.deepEqual(
    chords.map((chord) => chord.symbol),
    ["C", "Dm", "Em", "F", "G", "Am", "B°"],
  );
  assert.deepEqual(
    chords.map((chord) => chord.roman),
    ["I", "ii", "iii", "IV", "V", "vi", "vii°"],
  );
  assert.deepEqual(chords[0].notes, ["C", "E", "G"]);
  assert.deepEqual(chords[6].notes, ["B", "D", "F"]);
});

test("toutes les tonalités suivent le même enchaînement de degrés", () => {
  const expected = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
  for (const position of CIRCLE) {
    assert.deepEqual(
      diatonicChords(position.major).map((chord) => chord.roman),
      expected,
      `degrés faux pour ${position.major}`,
    );
  }
});

test("le cercle avance d'une quinte par cran", () => {
  assert.deepEqual(
    CIRCLE.map((position) => position.major),
    ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"],
  );
  assert.deepEqual(
    CIRCLE.map((position) => position.minor),
    ["A", "E", "B", "F#", "C#", "G#", "D#", "Bb", "F", "C", "G", "D"],
  );
});

test("le mineur relatif partage l'armure de son majeur", () => {
  for (const position of CIRCLE) {
    // La tonique mineure est trois quintes plus haut : son propre index de
    // quinte vaut donc l'armure du majeur + 3.
    assert.equal(fifthsIndex(position.minor), position.signature + 3);
  }
});

test("le bas du cercle porte les deux orthographes", () => {
  assert.deepEqual(CIRCLE[5].enharmonic, { major: "Cb", minor: "Ab" });
  assert.deepEqual(CIRCLE[6].enharmonic, { major: "Gb", minor: "Eb" });
  assert.deepEqual(CIRCLE[7].enharmonic, { major: "C#", minor: "A#" });
  assert.equal(CIRCLE[0].enharmonic, undefined);
});

test("une enharmonie retombe sur la même position du cercle", () => {
  assert.equal(circleIndexOf("Gb"), 6);
  assert.equal(circleIndexOf("F#"), 6);
  assert.equal(circleIndexOf("C#"), 7);
  assert.equal(circleIndexOf("Db"), 7);
});

test("les accords de septième de Do majeur", () => {
  const chords = diatonicChords("C", 4);
  assert.deepEqual(
    chords.map((chord) => chord.symbol),
    ["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7♭5"],
  );
  // Le chiffrage ne bouge pas : le V reste le V, qu'on le joue à trois ou
  // quatre sons.
  assert.deepEqual(
    chords.map((chord) => chord.roman),
    ["I", "ii", "iii", "IV", "V", "vi", "vii°"],
  );
  assert.deepEqual(chords[4].notes, ["G", "B", "D", "F"]);
});

test("toutes les tonalités donnent la même suite de septièmes", () => {
  const expected = ["maj7", "min7", "min7", "maj7", "dom7", "min7", "halfDim"];
  for (const position of CIRCLE) {
    assert.deepEqual(
      diatonicChords(position.major, 4).map((chord) => chord.type.id),
      expected,
      `septièmes fausses en ${position.major}`,
    );
  }
});

test("un ré maj7 vit en ré majeur et en la majeur", () => {
  const matches = keysContaining("D", chordTypeById("maj7"));
  assert.deepEqual(
    matches.map((match) => [match.tonic, match.chord.roman]),
    [
      ["D", "I"],
      ["A", "IV"],
    ],
  );
  // Et il y emmène ses voisins.
  const [inD] = matches;
  assert.deepEqual(
    inD.chords.map((chord) => chord.symbol),
    ["Dmaj7", "Em7", "F♯m7", "Gmaj7", "A7", "Bm7", "C♯m7♭5"],
  );
  assert.equal(inD.relativeMinor, "B");
});

test("le type d'un accord trahit son degré", () => {
  // C'est la règle qui rend la recherche inverse utile : un maj7 ne peut être
  // que I ou IV, un 7 que V, et ainsi de suite.
  const degrees = (root: string, id: string) =>
    keysContaining(root, chordTypeById(id)).map((match) => match.chord.roman);

  assert.deepEqual(degrees("C", "maj7"), ["I", "IV"]);
  assert.deepEqual(degrees("D", "min7"), ["ii", "iii", "vi"]);
  assert.deepEqual(degrees("G", "dom7"), ["V"]);
  assert.deepEqual(degrees("B", "halfDim"), ["vii°"]);
  assert.deepEqual(degrees("C", "major"), ["I", "IV", "V"]);
  assert.deepEqual(degrees("A", "minor"), ["ii", "iii", "vi"]);
  assert.deepEqual(degrees("B", "dim"), ["vii°"]);
});

test("les accords hors gamme ne trouvent aucun degré", () => {
  // Ni les sus (qui ne sont pas des empilements de tierces), ni l'augmenté, ni
  // la sixte, ni le diminué 7 ne sortent d'une gamme majeure. La liste vide est
  // la bonne réponse, pas un bug.
  for (const id of ["sus2", "sus4", "aug", "sixth", "dim7"]) {
    assert.deepEqual(
      keysContaining("C", chordTypeById(id)),
      [],
      `${id} ne devrait appartenir à aucune tonalité majeure`,
    );
  }
});

test("un ré6 ne se fait pas passer pour le vi de ré majeur", () => {
  // Ré6 (ré fa♯ la si) a exactement les notes d'un Sim7. Sans exiger que la
  // fondamentale corresponde, il se ferait passer pour le vi.
  const six = keysContaining("D", chordTypeById("sixth"));
  const seventh = keysContaining("B", chordTypeById("min7"));
  assert.deepEqual(six, []);
  assert.deepEqual(
    seventh.map((match) => [match.tonic, match.chord.roman]),
    [
      ["A", "ii"],
      ["G", "iii"],
      ["D", "vi"],
    ],
  );
});

test("l'accord cherché garde son orthographe dans la tonalité trouvée", () => {
  // Qui cherche un Fa♯ veut lire « Fa♯, degré IV de Do♯ majeur », et non
  // « Sol♭ … de Ré♭ majeur » — même son, mais pas la lettre demandée.
  const [, fourth] = keysContaining("F#", chordTypeById("major"));
  assert.equal(fourth.chord.root, "F#");
  assert.equal(fourth.tonic, "C#");
  assert.equal(fourth.chord.roman, "IV");

  const [, flat] = keysContaining("Gb", chordTypeById("major"));
  assert.equal(flat.chord.root, "Gb");
  assert.equal(flat.tonic, "Db");
});

test("les notes d'un accord sont correctement orthographiées", () => {
  const notes = (root: string, id: string) =>
    chordNotes(root, chordTypeById(id));

  assert.deepEqual(notes("D", "maj7"), ["D", "F#", "A", "C#"]);
  assert.deepEqual(notes("C", "major"), ["C", "E", "G"]);
  assert.deepEqual(notes("Bb", "min7"), ["Bb", "Db", "F", "Ab"]);
  // Le diminué 7 est le vrai test : la 4e lettre après ré est do, et il faut la
  // baisser — un Si sonnerait pareil mais serait faux.
  assert.deepEqual(notes("D", "dim7"), ["D", "F", "Ab", "Cb"]);
  // Les sus ne sautent pas de lettre comme les autres.
  assert.deepEqual(notes("D", "sus4"), ["D", "G", "A"]);
  assert.deepEqual(notes("D", "sus2"), ["D", "E", "A"]);
  assert.deepEqual(notes("D", "sixth"), ["D", "F#", "A", "B"]);
});

test("chaque note d'un accord porte une lettre différente", () => {
  for (const type of CHORD_TYPES) {
    for (const root of ["C", "D", "F#", "Gb", "Bb", "Eb", "B"]) {
      const letters = chordNotes(root, type).map((note) => note[0]);
      assert.equal(
        new Set(letters).size,
        letters.length,
        `lettre en double dans ${root}${type.suffix} : ${chordNotes(root, type).join(" ")}`,
      );
    }
  }
});

test("les notes d'un accord tombent sur les bonnes hauteurs", () => {
  for (const type of CHORD_TYPES) {
    for (const root of ["C", "D", "F#", "Gb", "Bb", "Eb", "B"]) {
      const heard = chordNotes(root, type).map(pitchClass);
      const wanted = type.intervals.map(
        (interval) => (pitchClass(root) + interval) % 12,
      );
      assert.deepEqual(heard, wanted, `${root}${type.suffix}`);
    }
  }
});

test("un accord de la tonalité s'orthographie comme l'accord seul", () => {
  // `diatonicChords` passe par l'armure, `chordNotes` par les lettres : les deux
  // chemins doivent aboutir au même endroit.
  for (const position of CIRCLE) {
    for (const size of [3, 4] as const) {
      for (const chord of diatonicChords(position.major, size)) {
        assert.deepEqual(
          chordNotes(chord.root, chord.type),
          chord.notes,
          `${chord.symbol} en ${position.major} majeur`,
        );
      }
    }
  }
});

test("chaque type d'accord a une empreinte unique", () => {
  const seen = new Set(CHORD_TYPES.map((type) => type.intervals.join(",")));
  assert.equal(seen.size, CHORD_TYPES.length);
});

test("un accord a autant de lettres que de notes", () => {
  // L'accord de sixte avait été défini à trois sons, sans sa quinte : ses
  // lettres et ses intervalles ne s'alignaient plus, et la 4e note sortait en
  // « La double dièse ».
  for (const type of CHORD_TYPES) {
    assert.equal(
      type.steps.length,
      type.intervals.length,
      `${type.label} : ${type.steps.length} lettres pour ${type.intervals.length} notes`,
    );
  }
});

test("un mode, ce sont les mêmes notes vues d'ailleurs", () => {
  // Mi dorien, ce n'est pas une gamme de plus : ce sont les notes de ré majeur,
  // centrées sur mi. Même armure, même cran du cercle.
  const dorien = scaleNotes(scaleTonic("D", scaleById("dorien")), scaleById("dorien"));
  assert.deepEqual(dorien, ["E", "F#", "G", "A", "B", "C#", "D"]);

  const majeur = majorScale("D");
  assert.deepEqual(
    [...dorien].sort(),
    [...majeur].sort(),
    "le mode et sa tonalité doivent avoir exactement les mêmes notes",
  );
});

test("les sept modes se lisent à leurs degrés", () => {
  const degres = (id: string) => scaleDegrees(scaleById(id));

  assert.deepEqual(degres("ionien"), ["1", "2", "3", "4", "5", "6", "7"]);
  assert.deepEqual(degres("dorien"), ["1", "2", "♭3", "4", "5", "6", "♭7"]);
  assert.deepEqual(degres("phrygien"), ["1", "♭2", "♭3", "4", "5", "♭6", "♭7"]);
  // La quarte augmentée du lydien : c'est elle qui le fait flotter.
  assert.deepEqual(degres("lydien"), ["1", "2", "3", "♯4", "5", "6", "7"]);
  assert.deepEqual(degres("mixolydien"), ["1", "2", "3", "4", "5", "6", "♭7"]);
  assert.deepEqual(degres("eolien"), ["1", "2", "♭3", "4", "5", "♭6", "♭7"]);
  assert.deepEqual(degres("locrien"), ["1", "♭2", "♭3", "4", "♭5", "♭6", "♭7"]);
});

test("la formule d'une gamme", () => {
  assert.deepEqual(scaleFormula(scaleById("ionien")), ["T", "T", "½", "T", "T", "T", "½"]);
  assert.deepEqual(scaleFormula(scaleById("dorien")), ["T", "½", "T", "T", "T", "½", "T"]);
});

test("on retrouve la tonalité dont un mode est issu", () => {
  // Mi dorien vient de ré majeur : le 2e degré de ré majeur est un mi.
  assert.deepEqual(parentKeyOf("E", scaleById("dorien")), { index: 2, key: "D" });
  assert.deepEqual(parentKeyOf("C", scaleById("ionien")), { index: 0, key: "C" });
  // Le lydien se pose sur le IV : sol lydien vient donc de ré majeur.
  assert.deepEqual(parentKeyOf("G", scaleById("lydien")), { index: 2, key: "D" });
  // Et l'orthographe suit la demande : un Sol♭ lydien vient de Ré♭ majeur.
  assert.deepEqual(parentKeyOf("Gb", scaleById("lydien")), { index: 7, key: "Db" });
});

test("une gamme retrouvée retombe sur sa tonique", () => {
  for (const scale of SCALES) {
    for (const position of CIRCLE) {
      const tonique = scaleTonic(position.major, scale);
      const { key } = parentKeyOf(tonique, scale);
      assert.equal(
        scaleTonic(key, scale),
        tonique,
        `${tonique} ${scale.name} ne retombe pas sur lui-même`,
      );
    }
  }
});

test("les gammes hors tonalité", () => {
  const notes = (id: string) =>
    scaleNotes("C", scaleById(id)).join(" ");

  // La pentatonique majeure, c'est le majeur amputé de ses deux notes qui
  // grincent : la quarte et la septième. Il ne reste que du solide.
  assert.equal(notes("penta-majeure"), "C D E G A");
  assert.equal(notes("penta-mineure"), "C Eb F G Bb");
  // La « blue note » : une quinte bémol qui ne s'écrit dans aucune gamme.
  assert.equal(notes("blues"), "C Eb F Gb G Bb");
  // Le mineur harmonique remonte sa septième pour retrouver une sensible — d'où
  // le saut d'un ton et demi entre la ♭6 et la 7, son parfum oriental.
  assert.equal(notes("mineur-harmonique"), "C D Eb F G Ab B");
  assert.equal(notes("mineur-melodique"), "C D Eb F G A B");
  assert.equal(notes("alteree"), "C Db Eb E Gb Ab Bb");
  // Huit notes pour sept lettres : le la sert deux fois. C'est ainsi qu'on
  // l'écrit vraiment.
  assert.equal(notes("dim-ton-demi"), "C D Eb F Gb Ab A B");
  assert.equal(notes("par-tons"), "C D E F# G# Bb");
});

test("les gammes hors tonalité ne sont modes de rien", () => {
  // C'est ce qui les rend indispensables : elles ne sortent d'aucune tonalité,
  // donc elles vont là où aucun mode ne peut aller.
  for (const id of ["penta-majeure", "blues", "alteree", "dim-ton-demi", "par-tons"]) {
    assert.equal(scaleById(id).parentDegree, undefined, id);
    // Leur tonique est simplement la note demandée : elles ne se posent sur
    // aucun degré.
    assert.equal(scaleTonic("Eb", scaleById(id)), "Eb");
  }
});

test("chaque gamme a autant de lettres que de notes, et des degrés nommés", () => {
  for (const scale of SCALES) {
    assert.equal(
      scale.steps.length,
      scale.intervals.length,
      `${scale.name} : ${scale.steps.length} lettres pour ${scale.intervals.length} notes`,
    );

    const degrees = scaleDegrees(scale);
    assert.equal(degrees.length, scale.intervals.length, scale.name);
    assert.ok(
      !degrees.some((degree) => degree.includes("undefined")),
      `${scale.name} : degré manquant`,
    );

    // Et les hauteurs doivent tomber juste, quelle que soit la tonique.
    for (const tonic of ["C", "F#", "Bb", "Eb"]) {
      const heard = scaleNotes(tonic, scale).map(pitchClass);
      const wanted = scale.intervals.map(
        (interval) => (pitchClass(tonic) + interval) % 12,
      );
      assert.deepEqual(heard, wanted, `${tonic} ${scale.name}`);
    }
  }
});

test("les accords sans degré ont enfin une gamme", () => {
  // C'était le cul-de-sac de l'app : ces accords n'appartiennent à aucune
  // tonalité, donc elle disait « pas de degré » et s'arrêtait là.
  const gammes = (id: string) =>
    scalesFor(chordTypeById(id)).map((scale) => scale.id);

  assert.deepEqual(gammes("dim7"), ["dim-ton-demi"]);
  assert.deepEqual(gammes("aug"), ["par-tons"]);
  assert.deepEqual(gammes("7#9"), ["alteree", "dim-demi-ton"]);
  assert.deepEqual(gammes("mmaj7"), ["mineur-melodique", "mineur-harmonique"]);
  assert.deepEqual(gammes("9#11"), ["lydien-dominant"]);

  // Et aucun accord ne doit rester orphelin.
  for (const type of CHORD_TYPES) {
    assert.ok(
      scalesFor(type).length > 0,
      `${type.label} : aucune gamme à jouer dessus`,
    );
  }
});

test("le mode d'un accord diatonique est celui de son degré", () => {
  // Le pont entre les deux moitiés de l'app : un accord diatonique reçoit le
  // mode de son degré. Le V, c'est le mixolydien.
  assert.ok(scalesFor(chordTypeById("dom7")).some((s) => s.id === "mixolydien"));
  assert.ok(scalesFor(chordTypeById("min7")).some((s) => s.id === "dorien"));
  assert.ok(scalesFor(chordTypeById("halfDim")).some((s) => s.id === "locrien"));
  assert.ok(scalesFor(chordTypeById("maj7")).some((s) => s.id === "ionien"));
});

test("le rôle de chaque note d'un accord", () => {
  const figures = (root: string, id: string) =>
    chordDegrees(root, chordTypeById(id)).map((degree) => degree.figure);
  const roles = (root: string, id: string) =>
    chordDegrees(root, chordTypeById(id)).map((degree) => degree.role);

  assert.deepEqual(figures("C", "major"), ["1", "3", "5"]);
  assert.deepEqual(figures("C", "minor"), ["1", "♭3", "5"]);
  // C'est la quinte diminuée qui sépare un diminué d'un mineur : leurs deux
  // premières notes sont pourtant identiques.
  assert.deepEqual(figures("C", "dim"), ["1", "♭3", "♭5"]);
  assert.deepEqual(figures("C", "aug"), ["1", "3", "♯5"]);
  assert.deepEqual(figures("D", "maj7"), ["1", "3", "5", "7"]);
  assert.deepEqual(figures("G", "dom7"), ["1", "3", "5", "♭7"]);
  assert.deepEqual(figures("B", "halfDim"), ["1", "♭3", "♭5", "♭7"]);
  // Au-delà de l'octave, la seconde devient une neuvième.
  assert.deepEqual(figures("C", "9"), ["1", "3", "5", "♭7", "9"]);
  assert.deepEqual(figures("C", "7#9"), ["1", "3", "5", "♭7", "♯9"]);
  assert.deepEqual(figures("C", "13"), ["1", "3", "5", "♭7", "9", "13"]);
  assert.deepEqual(figures("C", "sus4"), ["1", "4", "5"]);
  assert.deepEqual(figures("C", "sixth"), ["1", "3", "5", "6"]);

  assert.deepEqual(roles("C", "dim"), [
    "fondamentale",
    "tierce mineure",
    "quinte diminuée",
  ]);
  assert.deepEqual(roles("G", "dom7"), [
    "fondamentale",
    "tierce majeure",
    "quinte juste",
    "septième mineure",
  ]);
});

test("chaque note d'un accord a un rôle nommé", () => {
  for (const type of CHORD_TYPES) {
    for (const root of ["C", "F#", "Bb", "E"]) {
      const degrees = chordDegrees(root, type);
      assert.equal(degrees.length, type.intervals.length, `${root}${type.suffix}`);
      for (const degree of degrees) {
        assert.ok(
          degree.role && !degree.role.includes("undefined"),
          `${root}${type.suffix} : rôle manquant pour ${degree.note} (${degree.figure})`,
        );
      }
    }
  }
});

test("les libellés français", () => {
  assert.equal(frenchName("F#"), "fa dièse");
  assert.equal(frenchName("Bb"), "si bémol");
  assert.equal(frenchName("C"), "do");
  assert.equal(describeSignature("D"), "2 dièses");
  assert.equal(describeSignature("F"), "1 bémol");
  assert.equal(describeSignature("C"), "aucune altération");
});
