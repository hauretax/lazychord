import assert from "node:assert/strict";
import { test } from "node:test";

import { detectPitch } from "./pitch-detect.ts";
import { STRING_VOICES, pluckSamples } from "./synth.ts";
import { A4_HZ, A4_PITCH } from "./audio.ts";

const RATE = 48000;

/** La hauteur MIDI d'une fréquence, en nombre à virgule. */
function midiOf(hz: number): number {
  return A4_PITCH + 12 * Math.log2(hz / A4_HZ);
}

/** L'écart entre deux fréquences, en centièmes de demi-ton. */
function cents(measured: number, wanted: number): number {
  return Math.abs(1200 * Math.log2(measured / wanted));
}

function frequencyOf(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_PITCH) / 12);
}

/**
 * Le test qui justifie d'avoir isolé la DSP dans un fichier sans DOM.
 *
 * Une corde de synthèse fausse ressemble en tout point à une corde juste : elle
 * a la même enveloppe, le même timbre, et il faut une oreille exercée pour
 * entendre seize centièmes de demi-ton. On la mesure donc, avec le détecteur
 * écrit pour l'accordeur — l'app contient déjà de quoi se vérifier elle-même.
 *
 * C'est le piège classique de Karplus–Strong : la ligne à retard ne peut compter
 * qu'un nombre entier d'échantillons, alors que la période demandée n'est
 * jamais ronde. Sans rattrapage de la fraction, l'erreur est invisible dans le
 * grave et devient criante dans l'aigu.
 */
test("une corde pincée sonne juste sur toute la tessiture", () => {
  // Du mi grave de la guitare au la aigu du ukulélé : tout ce que l'app joue.
  for (let midi = 40; midi <= 84; midi++) {
    const wanted = frequencyOf(midi);
    const samples = pluckSamples(wanted, RATE, STRING_VOICES.pince, midi);

    // On écoute après l'attaque : le bruit d'excitation n'a pas encore de
    // hauteur, et le mesurer là n'aurait aucun sens.
    const window = samples.slice(2400, 2400 + 4096);
    const heard = detectPitch(window, RATE);

    assert.ok(heard !== null, `${midi} : aucune hauteur détectée`);
    const drift = cents(heard!, wanted);
    assert.ok(
      drift < 6,
      `${midi} (${wanted.toFixed(1)} Hz) : ${drift.toFixed(1)} cents d'écart, entendu ${heard!.toFixed(1)} Hz`,
    );
  }
});

test("une corde frappée sonne juste elle aussi", () => {
  // Le piano couvre plus large, et son second chœur désaccordé ne doit pas
  // déplacer la hauteur perçue : il l'épaissit, il ne la change pas.
  for (let midi = 36; midi <= 88; midi += 4) {
    const wanted = frequencyOf(midi);
    const samples = pluckSamples(wanted, RATE, STRING_VOICES.frappe, midi);
    // Le piano déborde des bornes de l'accordeur, qui vise des cordes de
    // guitare : on les élargit à sa tessiture.
    const heard = detectPitch(samples.slice(2400, 2400 + 4096), RATE, {
      minHz: 55,
      maxHz: 1400,
    });

    assert.ok(heard !== null, `${midi} : aucune hauteur détectée`);
    assert.ok(
      cents(heard!, wanted) < 6,
      `${midi} : ${cents(heard!, wanted).toFixed(1)} cents d'écart`,
    );
  }
});

/**
 * Le défaut que la justesse ne montre pas.
 *
 * Le filtre de boucle agit une fois par tour, et une corde aiguë en fait bien
 * plus par seconde qu'une grave. Réglé pour le grave, il éteignait le haut du
 * clavier avant qu'il ait sonné : la note tombait à un dix-millième de son
 * attaque en cinquante millisecondes. Elle était parfaitement juste — et
 * parfaitement inaudible. Aucun test de hauteur n'attrape ça ; il faut mesurer
 * ce qui reste.
 */
test("les aigus s'entendent autant que les graves", () => {
  for (const [name, voice] of Object.entries(STRING_VOICES)) {
    for (let midi = 40; midi <= 88; midi += 6) {
      const samples = pluckSamples(frequencyOf(midi), RATE, voice, midi);
      // Un vingtième de seconde après l'attaque : l'instant où l'on juge si une
      // note « sort » ou non.
      const level = Math.sqrt(energy(samples, 2400, 2400 + 4096));
      assert.ok(
        level > 0.02,
        `${name} ${midi} : niveau ${level.toFixed(4)}, la note ne sort pas`,
      );
    }
  }
});

/**
 * Une boucle instable diverge au lieu de s'éteindre, et le résultat ne s'entend
 * pas comme une note : c'est un hurlement qui sature le limiteur. Le test tient
 * en une ligne, mais c'est le seul rempart contre un réglage d'amortissement
 * qui passerait au-dessus de 1.
 */
test("une corde s'éteint, elle ne diverge jamais", () => {
  for (const voice of [STRING_VOICES.pince, STRING_VOICES.frappe]) {
    for (const midi of [40, 55, 69, 84]) {
      const samples = pluckSamples(frequencyOf(midi), RATE, voice, midi);

      for (const sample of samples) {
        assert.ok(Number.isFinite(sample), `${midi} : échantillon non fini`);
        assert.ok(Math.abs(sample) <= 1.0001, `${midi} : dépassement`);
      }

      const head = energy(samples, 0, RATE * 0.1);
      const tail = energy(samples, samples.length - RATE * 0.1, samples.length);
      assert.ok(tail < head * 0.5, `${midi} : la note ne s'éteint pas`);
    }
  }
});

test("la même note se refabrique à l'identique", () => {
  // Sans graine, deux lectures du même accord ne sonneraient pas pareil — et
  // aucun de ces tests ne pourrait plus rien affirmer.
  const a = pluckSamples(220, RATE, STRING_VOICES.pince, 57);
  const b = pluckSamples(220, RATE, STRING_VOICES.pince, 57);
  assert.deepEqual([...a.slice(0, 512)], [...b.slice(0, 512)]);
});

test("une corde grave garde de quoi vibrer", () => {
  // La ligne à retard doit rester assez longue pour porter la note. Le do grave
  // du piano est le cas limite de l'app.
  const samples = pluckSamples(frequencyOf(24), RATE, STRING_VOICES.frappe, 24);
  assert.ok(energy(samples, 0, RATE * 0.2) > 0.001, "note muette");
});

function energy(samples: Float32Array, from: number, to: number): number {
  let total = 0;
  const start = Math.max(0, Math.floor(from));
  const end = Math.min(samples.length, Math.floor(to));
  for (let i = start; i < end; i++) total += samples[i] * samples[i];
  return total / Math.max(1, end - start);
}

test("la hauteur MIDI et la fréquence se répondent", () => {
  assert.equal(Math.round(midiOf(A4_HZ)), A4_PITCH);
  assert.ok(cents(frequencyOf(60), 261.6256) < 0.5);
});
