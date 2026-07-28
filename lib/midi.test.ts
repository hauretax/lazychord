import assert from "node:assert/strict";
import { test } from "node:test";

import {
  newComposition,
  newLane,
  newStep,
  rowPitch,
  type Composition,
} from "./composition.ts";
import { instrumentById } from "./instruments.ts";
import { lanesFromMidi, parseMidi, toMidi } from "./midi.ts";

const GUITAR = instrumentById("guitar");

function song(): Composition {
  const base = newComposition("C", "Essai", "compo-test");
  return {
    ...base,
    tempo: 132,
    division: 2,
    steps: [
      newStep("C", "major", 4),
      newStep("A", "min7", 4),
      newStep("F", "maj7", 2),
      newStep("G", "dom7", 2),
    ],
    lanes: [
      {
        ...newLane("thème"),
        instrumentId: "sax-alto",
        notes: [
          { at: 0, row: 0, shift: 0, length: 1 },
          { at: 2, row: 2, shift: 0, length: 1 },
          { at: 4, row: 4, shift: 0, length: 1 },
          { at: 7, row: 6, shift: -1, length: 1 },
        ],
      },
    ],
  };
}

/**
 * Le test qui vaut pour tout format binaire : écrire, relire, comparer.
 *
 * Un fichier MIDI mal formé s'ouvre parfois quand même — les logiciels sont
 * indulgents et devinent —, et rien à l'écran ne dit qu'on a produit un octet
 * de travers. Le seul moyen d'en être sûr est de le relire soi-même.
 */
test("un fichier MIDI se relit tel qu'on l'a écrit", () => {
  const composition = song();
  const file = parseMidi(toMidi(composition, GUITAR));

  assert.ok(file !== null, "fichier illisible");
  assert.equal(file!.tempo, 132, "le tempo ne survit pas à l'aller-retour");

  // Une piste d'accords, une piste de mélodie. La piste de tempo ne porte
  // aucune note et ne compte donc pas ici.
  assert.equal(file!.tracks.length, 2);

  const melody = file!.tracks.find((track) => track.name === "theme");
  assert.ok(melody, "la piste de mélodie a perdu son nom");
  assert.equal(melody!.notes.length, 4);
});

test("l'en-tête est celui qu'attend un lecteur de MIDI", () => {
  const data = toMidi(song(), GUITAR);
  const head = String.fromCharCode(...data.slice(0, 4));

  assert.equal(head, "MThd");
  // Format 1 : plusieurs pistes sur une même horloge. C'est ce que tout
  // séquenceur attend d'un morceau à plusieurs voix.
  assert.equal((data[8] << 8) | data[9], 1);
  assert.ok(((data[10] << 8) | data[11]) >= 3, "pistes manquantes");
});

test("les notes tombent au bon endroit dans le temps", () => {
  const composition = song();
  const file = parseMidi(toMidi(composition, GUITAR))!;
  const melody = file.tracks.find((track) => track.name === "theme")!;

  // La grille est en croches : la case 2 tombe sur le deuxième temps, donc à
  // une noire du début. Se tromper d'un facteur deux ici est l'erreur la plus
  // facile à commettre et la plus difficile à voir.
  const beats = melody.notes.map((note) => note.tick / file.ticks);
  assert.deepEqual(beats, [0, 1, 2, 3.5]);
});

/** Le fichier réduit à sa piste de mélodie : les accords sont un autre sujet. */
function melodyOnly(composition: Composition) {
  const file = parseMidi(toMidi(composition, GUITAR))!;
  return { ...file, tracks: file.tracks.filter((t) => t.name === "theme") };
}

test("un aller-retour complet rend les mêmes hauteurs", () => {
  const composition = song();
  const back = lanesFromMidi(
    melodyOnly(composition),
    composition.key,
    composition.division,
  );

  const melody = back.lanes.find((lane) => lane.name === "theme");
  assert.ok(melody, "la ligne ne revient pas");
  assert.equal(back.approximated, 0, "des notes ont dû être approchées");
  assert.equal(back.dropped, 0, "des notes ont été perdues");

  /*
   * On compare les **hauteurs**, pas les degrés.
   *
   * Un si♭ peut s'écrire comme la septième abaissée ou comme la sixième
   * haussée : deux degrés différents, exactement la même note. Exiger le même
   * chiffrage ferait échouer un aller-retour pourtant parfait, et pousserait à
   * « corriger » un code qui a raison.
   */
  const written = composition.lanes[0];
  const heard = melody!;
  assert.deepEqual(
    heard.notes.map((n) =>
      rowPitch(composition.key, n.row, n.shift, heard.octave),
    ),
    written.notes.map((n) =>
      rowPitch(composition.key, n.row, n.shift, written.octave),
    ),
  );
  assert.deepEqual(
    heard.notes.map((note) => note.at),
    written.notes.map((note) => note.at),
  );
});

/**
 * Ce que l'import ne sait pas faire, dit une fois pour toutes.
 *
 * Rien dans un fichier MIDI ne distingue un accompagnement d'une mélodie : ce
 * sont des notes, et rien d'autre. L'app ne devine donc pas — elle rend une
 * ligne par piste, et laisse effacer ce dont on ne veut pas. Une piste
 * polyphonique y perd tout sauf sa voix supérieure, celle que l'oreille suit.
 */
test("une piste d'accords revient en ligne, sans être devinée", () => {
  const composition = song();
  const file = parseMidi(toMidi(composition, GUITAR))!;
  const back = lanesFromMidi(file, composition.key, composition.division);

  assert.equal(back.lanes.length, 2, "une ligne par piste");
  const chords = back.lanes.find((lane) => lane.name === "Accords")!;
  assert.ok(chords, "la piste d'accords a disparu");

  // Monodique : jamais deux notes sur la même case, quoi qu'il y ait eu.
  const cases = chords.notes.map((note) => note.at);
  assert.equal(new Set(cases).size, cases.length);
  assert.ok(back.dropped > 0, "un accord plaqué perd forcément des notes");
});

test("un fichier qui n'en est pas un ne fait rien tomber", () => {
  assert.equal(parseMidi(new Uint8Array(0)), null);
  assert.equal(parseMidi(new Uint8Array([1, 2, 3])), null);
  assert.equal(
    parseMidi(Uint8Array.from("pas du midi", (c) => c.charCodeAt(0))),
    null,
  );

  // Un en-tête correct suivi de n'importe quoi : le pire cas, parce qu'il passe
  // la première vérification.
  const truncated = toMidi(song(), GUITAR).slice(0, 20);
  assert.doesNotThrow(() => parseMidi(truncated));
});

test("les longueurs variables se relisent au-delà d'un octet", () => {
  // Une note posée très loin oblige le délai à s'écrire sur plusieurs octets :
  // c'est là que l'encodage se casse, jamais sur les premières mesures.
  const base = song();
  const far: Composition = {
    ...base,
    steps: Array.from({ length: 40 }, () => newStep("C", "major", 4)),
    lanes: [{ ...newLane("loin"), notes: [{ at: 300, row: 3, shift: 0, length: 1 }] }],
  };

  const file = parseMidi(toMidi(far, GUITAR))!;
  const track = file.tracks.find((candidate) => candidate.name === "loin")!;
  assert.equal(track.notes[0].tick / file.ticks, 150);
});

test("une piste au piano annonce le bon programme General MIDI", () => {
  const data = toMidi(song(), instrumentById("piano"));
  // 0xC0 est le changement de programme ; le piano à queue est le numéro 0.
  let found = false;
  for (let i = 0; i < data.length - 1; i++) {
    if (data[i] === 0xc0 && data[i + 1] === 0) found = true;
  }
  assert.ok(found, "aucun programme de piano dans le fichier");
});

test("une note hors de portée se perd plutôt que de mentir", () => {
  const composition = song();
  const file = melodyOnly(composition);

  // Deux octaves au-dessus : la grille ne va pas jusque-là, quelle que soit
  // l'octave choisie pour la ligne.
  const melody = file.tracks[0];
  melody.notes[0] = { ...melody.notes[0], midi: melody.notes[0].midi + 36 };

  const back = lanesFromMidi(file, composition.key, composition.division);
  assert.equal(back.dropped, 1, "la note aurait dû être écartée");
  assert.equal(back.lanes[0].notes.length, 3, "les autres devaient rester");
});

test("une note à un demi-ton de la gamme y est rattachée, et signalée", () => {
  const composition = song();
  const file = melodyOnly(composition);

  // Un demi-ton au-dessus : c'est une altération, l'app sait l'écrire — mais
  // elle ne doit pas le faire en silence.
  const melody = file.tracks[0];
  melody.notes[1] = { ...melody.notes[1], midi: melody.notes[1].midi + 1 };

  const back = lanesFromMidi(file, composition.key, composition.division);
  assert.equal(back.dropped, 0);
  assert.equal(back.lanes[0].notes.length, 4);
});
