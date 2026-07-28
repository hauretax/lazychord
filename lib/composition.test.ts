import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BARS,
  DEFAULT_TEMPO,
  FORMAT,
  MELODY_ROWS,
  TEMPO_MAX,
  beatOf,
  eventsOf,
  intoBars,
  newComposition,
  newLane,
  newStep,
  noteEnd,
  parseComposition,
  putNote,
  parseLibrary,
  rowFigure,
  rowNote,
  rowPitch,
  shiftAfter,
  stepAt,
  toStored,
  totalBeats,
  type Composition,
} from "./composition.ts";
import { CIRCLE, majorScale, pitch, pitchClass, type Note } from "./theory.ts";

const KEYS: Note[] = [
  ...CIRCLE.map((position) => position.major),
  ...CIRCLE.flatMap((position) =>
    position.enharmonic ? [position.enharmonic.major] : [],
  ),
];

/** Une petite grille : Do quatre temps, Lam deux, Fa deux, Sol quatre. */
function grid(): Composition {
  const composition = newComposition("C", "Essai", "compo-test");
  composition.steps = [
    newStep("C", "major", 4),
    newStep("A", "minor", 2),
    newStep("F", "major", 2),
    newStep("G", "major", 4),
  ];
  return composition;
}

test("la grille se mesure en temps", () => {
  const composition = grid();
  assert.equal(totalBeats(composition.steps), 12);
  assert.equal(beatOf(composition.steps, 0), 0);
  assert.equal(beatOf(composition.steps, 2), 6);
  assert.equal(beatOf(composition.steps, 4), 12);
});

test("on sait quel accord sonne à chaque temps", () => {
  const { steps } = grid();
  assert.equal(stepAt(steps, 0)?.index, 0);
  assert.equal(stepAt(steps, 3)?.index, 0);
  assert.equal(stepAt(steps, 4)?.index, 1);
  assert.equal(stepAt(steps, 6)?.index, 2);
  assert.equal(stepAt(steps, 11)?.index, 3);
  // Au-delà de la grille, plus rien ne sonne — et surtout pas le dernier accord.
  assert.equal(stepAt(steps, 12), undefined);
});

test("un accord ne se coupe jamais en deux mesures", () => {
  const { steps } = grid();
  const bars = intoBars(steps, 4);
  assert.deepEqual(
    bars.map((bar) => [bar.number, bar.beat, bar.beats]),
    [
      [1, 0, 4],
      [2, 4, 4],
      [3, 8, 4],
    ],
  );

  // Un accord plus long qu'une mesure occupe sa propre mesure élargie plutôt
  // que de se faire scier : une grille d'accords se lit comme ça.
  const long = intoBars(
    [newStep("C", "major", 8), newStep("G", "major", 4)],
    4,
  );
  assert.deepEqual(
    long.map((bar) => bar.beats),
    [8, 4],
  );

  assert.deepEqual(intoBars([], 4), []);
});

test("la valse aussi", () => {
  const bars = intoBars(
    [newStep("C", "major", 3), newStep("G", "major", 3)],
    3,
  );
  assert.deepEqual(
    bars.map((bar) => bar.beat),
    [0, 3],
  );
  assert.ok(BARS.includes(3));
});

test("les lignes de la mélodie sont les degrés de la gamme", () => {
  // Le do central pour la tonique de do majeur, et son octave sept lignes plus
  // haut : c'est la promesse de la grille.
  assert.equal(rowPitch("C", 0), pitch("C4"));
  assert.equal(rowPitch("C", 7), pitch("C5"));
  assert.equal(rowPitch("C", 1), pitch("D4"));
  assert.equal(rowPitch("C", 4), pitch("G4"));

  // La tonique se pose sur sa propre hauteur : le la de la majeur est le la 440.
  assert.equal(rowPitch("A", 0), pitch("A4"));
  // Et la tierce de la majeur est un do♯, quatre demi-tons plus haut.
  assert.equal(rowPitch("A", 2), pitch("A4") + 4);
});

test("une octave de ligne déplace la mélodie d'exactement douze demi-tons", () => {
  for (const key of KEYS) {
    for (let row = 0; row < MELODY_ROWS; row++) {
      assert.equal(rowPitch(key, row, 0, -1) + 12, rowPitch(key, row, 0, 0));
      assert.equal(rowPitch(key, row, 0, 1) - 12, rowPitch(key, row, 0, 0));
    }
  }
});

test("les huit lignes montent, et la huitième est l'octave de la première", () => {
  for (const key of KEYS) {
    const pitches = Array.from({ length: MELODY_ROWS }, (_, row) =>
      rowPitch(key, row),
    );
    for (let row = 1; row < MELODY_ROWS; row++) {
      const step = pitches[row] - pitches[row - 1];
      assert.ok(
        step === 1 || step === 2,
        `${key} : ${step} demi-tons entre les lignes ${row - 1} et ${row}`,
      );
    }
    assert.equal(pitches[7] - pitches[0], 12, key);

    // Et les sept premières lignes sont exactement la gamme, pas autre chose.
    assert.deepEqual(
      [...new Set(pitches.slice(0, 7).map((midi) => midi % 12))].sort(
        (a, b) => a - b,
      ),
      [...new Set(majorScale(key).map(pitchClass))].sort((a, b) => a - b),
      key,
    );
  }
});

test("une altération ponctuelle vaut un demi-ton, dans les deux sens", () => {
  for (const key of KEYS) {
    for (let row = 0; row < MELODY_ROWS; row++) {
      assert.equal(rowPitch(key, row, 1), rowPitch(key, row) + 1);
      assert.equal(rowPitch(key, row, -1), rowPitch(key, row) - 1);
      // Et la note altérée s'écrit à la hauteur qu'elle sonne.
      assert.equal(
        pitchClass(rowNote(key, row, 1)),
        rowPitch(key, row, 1) % 12,
        `${key}, ligne ${row}`,
      );
      assert.equal(
        pitchClass(rowNote(key, row, -1)),
        (rowPitch(key, row, -1) + 12) % 12,
        `${key}, ligne ${row}`,
      );
    }
  }
});

test("une altération ne s'accole pas au nom", () => {
  // La tierce de fa♯ majeur est un la♯ ; baissée, c'est un la — surtout pas un
  // « la dièse bémol ». Sept quintes en arrière, et c'est réglé.
  assert.equal(rowNote("F#", 2), "A#");
  assert.equal(rowNote("F#", 2, -1), "A");
  assert.equal(rowNote("C", 0, 1), "C#");
  assert.equal(rowNote("C", 6, -1), "Bb");
  assert.equal(rowNote("C", 7), "C");
});

test("le chiffrage des lignes", () => {
  assert.equal(rowFigure(0), "1");
  assert.equal(rowFigure(2), "3");
  assert.equal(rowFigure(2, -1), "♭3");
  assert.equal(rowFigure(4, 1), "♯5");
  assert.equal(rowFigure(7), "8");
});

test("la partition à jouer mêle les accords et les lignes, dans l'ordre", () => {
  const composition = grid();
  const lane = newLane("thème");
  lane.notes = [
    { at: 0, row: 0, shift: 0, length: 1 },
    { at: 9, row: 4, shift: 0, length: 1 },
  ];
  composition.lanes = [lane];

  const events = eventsOf(composition);
  const chords = events.filter((event) => event.kind === "accord");
  assert.deepEqual(
    chords.map((event) => [event.beat, event.beats]),
    [
      [0, 4],
      [4, 2],
      [6, 2],
      [8, 4],
    ],
  );

  // La division vaut deux : la case 9 tombe donc sur le temps 4,5.
  const notes = events.filter((event) => event.kind === "note");
  assert.deepEqual(
    notes.map((event) => [event.beat, event.beats, event.midi]),
    [
      [0, 0.5, pitch("C4")],
      [4.5, 0.5, pitch("G4")],
    ],
  );

  // Les évènements sont triés : l'ordonnanceur les lit sans y revenir.
  const beats = events.map((event) => event.beat);
  assert.deepEqual(
    beats,
    [...beats].sort((a, b) => a - b),
  );
});

test("une ligne coupée ne sonne pas, une note hors grille non plus", () => {
  const composition = grid();
  const muet = newLane("basse");
  muet.muted = true;
  muet.notes = [{ at: 0, row: 0, shift: 0, length: 1 }];

  const debordant = newLane("thème");
  // La grille fait douze temps, soit vingt-quatre cases : la 40e est dehors.
  debordant.notes = [
    { at: 40, row: 0, shift: 0, length: 1 },
    { at: 2, row: 1, shift: 0, length: 1 },
  ];

  composition.lanes = [muet, debordant];
  const notes = eventsOf(composition).filter((event) => event.kind === "note");
  assert.equal(notes.length, 1);
  assert.equal(notes[0].beat, 1);
});

test("insérer un accord pousse les paroles et la mélodie avec lui", () => {
  const composition = grid();
  const lane = newLane("thème");
  // Division 2 : la case 4 tombe sur le temps 2, la case 12 sur le temps 6.
  lane.notes = [
    { at: 4, row: 0, shift: 0, length: 1 },
    { at: 12, row: 3, shift: 0, length: 1 },
  ];
  composition.lanes = [lane];
  composition.texts = [
    { at: 0, kind: "repere", text: "Couplet" },
    { at: 2, kind: "parole", text: "avant" },
    { at: 6, kind: "parole", text: "après" },
  ];

  // On glisse quatre temps au temps 4 : ce qui est avant ne bouge pas.
  const pousse = shiftAfter(composition, 4, 4);
  assert.deepEqual(
    pousse.texts.map((text) => [text.at, text.text]),
    [
      [0, "Couplet"],
      [2, "avant"],
      [10, "après"],
    ],
  );
  assert.deepEqual(
    pousse.lanes[0].notes.map((note) => note.at),
    [4, 20],
  );

  // Et reprendre les quatre temps les rend : le décalage est réversible.
  const rendu = shiftAfter(pousse, 4, -4);
  assert.deepEqual(rendu.texts, composition.texts);
  assert.deepEqual(rendu.lanes[0].notes, composition.lanes[0].notes);
});

test("un décalage négatif efface ce qu'il écraserait, pas le reste", () => {
  const composition = grid();
  composition.texts = [
    { at: 0, kind: "parole", text: "un" },
    { at: 5, kind: "parole", text: "deux" },
    { at: 9, kind: "parole", text: "trois" },
  ];

  // On retire les quatre temps qui commencent au temps 4 : « deux » vivait
  // dedans, il disparaît avec eux.
  const coupe = shiftAfter(composition, 4, -4);
  assert.deepEqual(
    coupe.texts.map((text) => [text.at, text.text]),
    [
      [0, "un"],
      [5, "trois"],
    ],
  );
});

test("une composition se relit à l'identique", () => {
  const composition = grid();
  composition.tempo = 132;
  composition.size = 4;
  composition.lanes = [newLane("basse", -1)];
  composition.lanes[0].notes = [{ at: 3, row: 2, shift: -1, length: 1 }];
  composition.texts = [
    { at: 0, kind: "repere", text: "Couplet" },
    { at: 1, kind: "parole", text: "un" },
  ];

  const reread = parseComposition(
    JSON.parse(JSON.stringify(toStored(composition))),
  );
  assert.ok(reread);
  // Les identifiants sont refabriqués — ils ne servent qu'au rendu.
  assert.deepEqual(
    { ...reread, steps: reread.steps.map(({ id, ...rest }) => rest) },
    {
      ...composition,
      steps: composition.steps.map(({ id, ...rest }) => rest),
      lanes: reread.lanes,
    },
  );
  assert.deepEqual(
    reread.steps.map((step) => [step.root, step.typeId, step.beats]),
    [
      ["C", "major", 4],
      ["A", "minor", 2],
      ["F", "major", 2],
      ["G", "major", 4],
    ],
  );
  assert.deepEqual(reread.lanes[0].notes, [
    { at: 3, row: 2, shift: -1, length: 1 },
  ]);
  assert.deepEqual(reread.texts, composition.texts);
});

test("une relecture ne lève jamais, quoi qu'on lui donne", () => {
  const garbage: unknown[] = [
    null,
    undefined,
    0,
    "",
    "{}",
    [],
    {},
    { version: 99, key: "C" },
    { version: FORMAT },
    { version: FORMAT, key: "H" },
    { version: FORMAT, key: 42 },
    { version: FORMAT, key: "C", steps: "beaucoup" },
    { version: FORMAT, key: "C", lanes: [null, 3] },
  ];

  for (const value of garbage) {
    assert.doesNotThrow(() => parseComposition(value), JSON.stringify(value));
  }

  // Une version inconnue est ignorée, pas devinée : mieux vaut une composition
  // qui n'apparaît pas qu'une composition lue de travers.
  assert.equal(parseComposition({ version: 99, key: "C" }), null);
  assert.equal(parseComposition({ version: FORMAT, key: "H" }), null);
  assert.equal(parseComposition({ version: FORMAT }), null);
});

test("un accord illisible coûte l'accord, pas la chanson", () => {
  const stored = {
    version: FORMAT,
    id: "x",
    name: "Bancale",
    key: "C",
    steps: [
      { root: "C", type: "major", beats: 4 },
      { root: "C", type: "accord-de-la-mort", beats: 4 },
      { root: "Zb", type: "major", beats: 4 },
      { root: "G", type: "major", beats: 0 },
      { root: "F", type: "major", beats: 2 },
    ],
  };

  const composition = parseComposition(stored);
  assert.ok(composition);
  assert.deepEqual(
    composition.steps.map((step) => step.root),
    ["C", "F"],
  );
  assert.equal(composition.name, "Bancale");
});

test("les réglages hors bornes sont ramenés dans le rang", () => {
  const composition = parseComposition({
    version: FORMAT,
    id: "x",
    name: "Trop",
    key: "C",
    tempo: 9000,
    bar: 17,
    division: 3,
  });
  assert.ok(composition);
  assert.equal(composition.tempo, TEMPO_MAX);
  assert.equal(composition.bar, 4);
  assert.equal(composition.division, 2);

  const vide = parseComposition({ version: FORMAT, id: "y", key: "C" });
  assert.equal(vide?.tempo, DEFAULT_TEMPO);
  assert.equal(vide?.name, "Sans titre");
});

test("la bibliothèque écarte ce qu'elle ne sait pas lire", () => {
  const library = parseLibrary({
    version: FORMAT,
    currentId: "b",
    items: [
      { version: FORMAT, id: "a", name: "Une", key: "C" },
      "n'importe quoi",
      { version: 42, id: "b", name: "Deux", key: "G" },
      { version: FORMAT, id: "c", name: "Trois", key: "Gb" },
    ],
  });

  assert.deepEqual(
    library.items.map((item) => item.id),
    ["a", "c"],
  );
  // La composition ouverte a disparu à la relecture : on n'en pointe aucune
  // plutôt qu'un identifiant fantôme.
  assert.equal(library.currentId, null);

  assert.deepEqual(parseLibrary(null), { items: [], currentId: null });
  assert.deepEqual(parseLibrary([1, 2]), { items: [], currentId: null });
});

test("une composition neuve est vide, nommée et à sa tonalité", () => {
  const composition = newComposition("Eb");
  assert.equal(composition.version, FORMAT);
  assert.equal(composition.name, "Sans titre");
  assert.equal(composition.key, "Eb");
  assert.deepEqual(composition.steps, []);
  assert.deepEqual(composition.lanes, []);
  assert.deepEqual(composition.texts, []);
  assert.deepEqual(eventsOf(composition), []);
});

/* ------------------------------------------------ La longueur d'une note */

/**
 * Une ligne de mélodie est monodique, et ça doit rester vrai quoi qu'on fasse.
 *
 * C'est la règle que la longueur des notes met en danger : allonger une note,
 * c'est la faire empiéter sur les suivantes. Si on ne fait rien, deux notes se
 * superposent et la ligne joue un intervalle — exactement ce que la grille
 * prétend interdire, et ce qu'un saxophone ne sait même pas produire.
 */
test("une note allongée écarte celles qu'elle recouvre", () => {
  const notes = [
    { at: 0, row: 0, shift: 0, length: 1 },
    { at: 2, row: 1, shift: 0, length: 1 },
    { at: 4, row: 2, shift: 0, length: 1 },
  ];

  const held = putNote(notes, { at: 0, row: 0, shift: 0, length: 5 });

  assert.deepEqual(
    held.map((note) => `${note.at}:${note.length}`),
    ["0:5"],
    "les notes recouvertes devaient disparaître",
  );

  // Et rien ne se chevauche jamais, quelle que soit la longueur demandée.
  for (const length of [1, 2, 3, 8, 16]) {
    const after = putNote(notes, { at: 1, row: 3, shift: 0, length });
    for (let i = 1; i < after.length; i++) {
      assert.ok(
        after[i].at > noteEnd(after[i - 1]),
        `chevauchement avec une longueur de ${length}`,
      );
    }
  }
});

test("une note qui précède est raccourcie, pas effacée", () => {
  // On n'a pas demandé à la supprimer : seulement à écrire après elle. La
  // perdre entièrement serait une punition sans rapport avec le geste.
  const notes = [{ at: 0, row: 0, shift: 0, length: 8 }];
  const after = putNote(notes, { at: 4, row: 2, shift: 0, length: 2 });

  assert.equal(after.length, 2);
  assert.deepEqual(
    after.map((note) => `${note.at}:${note.length}`),
    ["0:4", "4:2"],
  );
});

test("une note tenue sonne le temps qu'on lui a donné", () => {
  const base = newComposition("C", "Essai", "c1");
  const composition = {
    ...base,
    division: 2,
    steps: [newStep("C", "major", 4)],
    lanes: [
      {
        ...newLane("thème"),
        notes: [
          { at: 0, row: 0, shift: 0, length: 4 },
          { at: 4, row: 2, shift: 0, length: 1 },
        ],
      },
    ],
  };

  const notes = eventsOf(composition).filter((event) => event.kind === "note");
  // Quatre cases en croches font deux temps ; une case en fait un demi.
  assert.deepEqual(
    notes.map((event) => event.beats),
    [2, 0.5],
  );
});

test("une note tenue ne déborde pas de la grille", () => {
  // Sans plafond, la note traînerait dans le vide — et en boucle, elle
  // chevaucherait son propre recommencement.
  const base = newComposition("C", "Essai", "c1");
  const composition = {
    ...base,
    division: 2,
    steps: [newStep("C", "major", 2)],
    lanes: [
      { ...newLane("thème"), notes: [{ at: 2, row: 0, shift: 0, length: 16 }] },
    ],
  };

  const [note] = eventsOf(composition).filter((event) => event.kind === "note");
  assert.equal(note.beat, 1);
  assert.equal(note.beats, 1, "la note dépasse la fin de la grille");
});

test("une composition d'avant les durées se relit sans en perdre", () => {
  // Le champ n'existait pas : son absence n'est pas une erreur, c'est une
  // version antérieure, et la note y valait une case.
  const raw = {
    version: FORMAT,
    name: "Ancienne",
    key: "C",
    size: 3,
    tempo: 90,
    bar: 4,
    division: 2,
    steps: [{ root: "C", type: "major", beats: 4 }],
    lanes: [{ name: "thème", notes: [{ at: 0, row: 0, shift: 0 }] }],
    texts: [],
  };

  const parsed = parseComposition(raw);
  assert.ok(parsed, "composition refusée");
  assert.equal(parsed!.lanes[0].notes[0].length, 1);
});
