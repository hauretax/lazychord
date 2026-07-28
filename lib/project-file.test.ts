import assert from "node:assert/strict";
import { test } from "node:test";

import {
  newComposition,
  newLane,
  newStep,
  type Composition,
} from "./composition.ts";
import { fileName, parseProjectFile, toProjectFile } from "./project-file.ts";

function song(): Composition {
  const base = newComposition("Eb", "Ma chanson", "compo-1");
  return {
    ...base,
    tempo: 108,
    bar: 3,
    division: 4,
    steps: [newStep("Eb", "maj7", 3), newStep("Bb", "dom7", 3)],
    lanes: [
      {
        ...newLane("thème"),
        instrumentId: "sax-alto",
        gain: 0.4,
        muted: true,
        octave: 1,
        notes: [
          { at: 0, row: 0, shift: 0, length: 1 },
          { at: 5, row: 4, shift: 1, length: 1 },
        ],
      },
    ],
    texts: [
      { at: 0, kind: "parole", text: "au clair" },
      { at: 3, kind: "repere", text: "refrain" },
    ],
  };
}

/**
 * Le test qui justifie l'existence du fichier de projet.
 *
 * Sa raison d'être est de garder **tout** ce que le MIDI perd : les paroles,
 * les repères, la tonalité, l'instrument de chaque ligne. Si l'aller-retour en
 * égare un seul, le fichier ne tient pas sa promesse et il vaudrait mieux ne
 * pas le proposer.
 */
test("un projet enregistré revient entier", () => {
  const written = song();
  const read = parseProjectFile(toProjectFile([written]));

  assert.ok(read !== null, "fichier illisible");
  assert.equal(read!.skipped, 0);
  assert.equal(read!.compositions.length, 1);

  const back = read!.compositions[0];
  assert.equal(back.name, "Ma chanson");
  assert.equal(back.key, "Eb");
  assert.equal(back.tempo, 108);
  assert.equal(back.bar, 3);
  assert.equal(back.division, 4);

  assert.deepEqual(
    back.steps.map((step) => `${step.root}${step.typeId}:${step.beats}`),
    ["Ebmaj7:3", "Bbdom7:3"],
  );

  const lane = back.lanes[0];
  assert.equal(
    lane.name,
    "thème",
    "le nom garde ses accents, contrairement au MIDI",
  );
  assert.equal(
    lane.instrumentId,
    "sax-alto",
    "l'instrument de la ligne se perd",
  );
  assert.equal(lane.octave, 1);
  assert.equal(lane.gain, 0.4);
  assert.equal(lane.muted, true);
  assert.deepEqual(lane.notes, written.lanes[0].notes);

  assert.deepEqual(back.texts, written.texts, "les paroles ne reviennent pas");
});

test("plusieurs compositions tiennent dans un fichier", () => {
  const a = song();
  const b = { ...song(), id: "compo-2", name: "Une autre" };
  const read = parseProjectFile(toProjectFile([a, b]));

  assert.equal(read!.compositions.length, 2);
  assert.deepEqual(
    read!.compositions.map((item) => item.name),
    ["Ma chanson", "Une autre"],
  );
});

test("une composition abîmée n'emporte pas les autres", () => {
  const raw = JSON.parse(toProjectFile([song(), song()]));
  // On casse l'identité de la première : plus de tonalité lisible.
  raw.compositions[0].key = 42;

  const read = parseProjectFile(JSON.stringify(raw));
  assert.ok(read !== null, "tout le fichier a été refusé");
  assert.equal(read!.compositions.length, 1);
  assert.equal(read!.skipped, 1, "l'app doit pouvoir dire ce qu'elle a écarté");
});

test("un fichier qui n'est pas un projet est refusé, sans exception", () => {
  assert.equal(parseProjectFile(""), null);
  assert.equal(parseProjectFile("{"), null);
  assert.equal(parseProjectFile("null"), null);
  assert.equal(parseProjectFile("[1,2,3]"), null);
  assert.equal(parseProjectFile('{"app":"autre chose"}'), null);
  assert.doesNotThrow(() =>
    parseProjectFile('{"compositions":"pas un tableau"}'),
  );
});

test("une composition seule, sans enveloppe, s'ouvre quand même", () => {
  // La forme la plus probable d'un fichier bricolé à la main. La refuser
  // n'apporterait rien à personne.
  const raw = JSON.parse(toProjectFile([song()])).compositions[0];
  const read = parseProjectFile(JSON.stringify(raw));

  assert.ok(read !== null);
  assert.equal(read!.compositions[0].name, "Ma chanson");
});

test("le nom du fichier se retrouve six mois plus tard", () => {
  assert.equal(fileName("Ma chanson", "json"), "ma-chanson.json");
  assert.equal(fileName("Été à Nîmes !", "mid"), "ete-a-nimes.mid");
  // Un nom vide ou fait uniquement de ponctuation ne doit pas donner un
  // fichier appelé « .json », que le système refuserait.
  assert.equal(fileName("", "json"), "harmonia.json");
  assert.equal(fileName("???", "json"), "harmonia.json");
});
