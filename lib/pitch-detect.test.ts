import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MIN_LEVEL,
  centsBetween,
  detectPitch,
  level,
  median,
  nearestTarget,
} from "./pitch-detect.ts";

/** La fréquence d'échantillonnage la plus courante, celle du disque compact. */
const RATE = 44100;

/** La fenêtre que rend un analyseur de 2048 points : 46 millisecondes. */
const SIZE = 2048;

/**
 * Un son fabriqué : une fondamentale et ses harmoniques, chacun avec son poids.
 * `[1]` donne une sinusoïde pure, `[0, 1, 0.8]` un son dont la fondamentale
 * manque — le cas qui piège les détecteurs naïfs.
 */
function tone(hz: number, weights: number[], amplitude = 0.3): Float32Array {
  const samples = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    let value = 0;
    weights.forEach((weight, harmonic) => {
      value +=
        weight * Math.sin((2 * Math.PI * hz * (harmonic + 1) * i) / RATE);
    });
    samples[i] = amplitude * value;
  }
  return samples;
}

/** L'écart en cents entre ce qu'on a trouvé et ce qu'on cherchait. */
function errorInCents(found: number | null, expected: number): number {
  assert.ok(found !== null, "aucune hauteur détectée");
  return Math.abs(centsBetween(found, expected));
}

test("une sinusoïde à 440 Hz est reconnue au cent près", () => {
  assert.ok(errorInCents(detectPitch(tone(440, [1]), RATE), 440) < 1);
});

test("les cordes à vide des six instruments tombent juste", () => {
  // Du mi grave de la guitare au la du ukulélé : tout l'ambitus qui nous occupe.
  for (const hz of [82.41, 110, 146.83, 196, 246.94, 261.63, 329.63, 440]) {
    assert.ok(
      errorInCents(detectPitch(tone(hz, [1, 0.5, 0.3, 0.2]), RATE), hz) < 2,
      `${hz} Hz mal détecté`,
    );
  }
});

test("un son riche en harmoniques ne se fait pas piéger par l'octave", () => {
  // Une corde pincée : une dent de scie, dont chaque harmonique décroît en 1/n.
  const sawtooth = Array.from({ length: 12 }, (_, n) => 1 / (n + 1));
  const hz = 98; // le sol grave de la guitare
  const found = detectPitch(tone(hz, sawtooth), RATE);
  assert.ok(errorInCents(found, hz) < 3);
});

test("la fondamentale manquante ne fait pas répondre l'octave au-dessus", () => {
  // Le haut-parleur d'un téléphone ne descend pas à 110 Hz : il n'en laisse
  // passer que les harmoniques. La période, elle, reste celle du 110.
  const found = detectPitch(tone(110, [0, 1, 0.7, 0.5, 0.3]), RATE);
  assert.ok(errorInCents(found, 110) < 3);
});

test("un signal trop faible ne rend rien plutôt que du bruit", () => {
  const whisper = tone(220, [1], 0.001);
  assert.ok(level(whisper) < MIN_LEVEL);
  assert.equal(detectPitch(whisper, RATE), null);
});

test("le silence complet ne rend rien", () => {
  assert.equal(detectPitch(new Float32Array(SIZE), RATE), null);
});

test("un bruit sans hauteur ne rend rien", () => {
  // Un générateur à graine fixe : un test qui échoue une fois sur dix ne sert
  // à rien.
  let seed = 12345;
  const noise = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    noise[i] = (seed / 2147483648) * 2 - 1;
  }
  assert.equal(detectPitch(noise, RATE), null);
});

test("une hauteur hors de portée d'une corde est écartée", () => {
  // Un sifflement à 2 kHz, un grondement à 40 Hz : aucun des deux n'est une
  // corde à vide, et l'accordeur n'a rien à en dire.
  assert.equal(detectPitch(tone(2000, [1]), RATE), null);
  assert.equal(detectPitch(tone(40, [1]), RATE), null);
});

test("les cents mesurent des rapports, pas des différences", () => {
  assert.equal(centsBetween(440, 440), 0);
  assert.ok(Math.abs(centsBetween(880, 440) - 1200) < 1e-9);
  assert.ok(Math.abs(centsBetween(220, 440) + 1200) < 1e-9);
  // Un demi-tempéré, c'est exactement cent cents — d'un la à un la dièse.
  assert.ok(Math.abs(centsBetween(440 * 2 ** (1 / 12), 440) - 100) < 1e-9);
});

test("la corde visée est la plus proche à l'oreille, pas en hertz", () => {
  // Un ukulélé sol aigu : sol4 do4 mi4 la4, dans l'ordre du diagramme. Sa corde
  // la plus aiguë est tout à gauche, et le rang rendu suit cet ordre-là.
  const ukulele = [392, 261.63, 329.63, 440];

  assert.equal(nearestTarget(392, ukulele)?.index, 0);
  assert.equal(nearestTarget(261.63, ukulele)?.index, 1);
  assert.equal(nearestTarget(440, ukulele)?.index, 3);

  // Entre le mi grave de la guitare (82,41) et le la d'à côté (110), un son à
  // 100 Hz est plus près du la à l'oreille (−166 cents) que du mi (+334), alors
  // qu'en hertz il en est à dix unités de moins.
  const guitare = [82.41, 110, 146.83, 196, 246.94, 329.63];
  assert.equal(nearestTarget(100, guitare)?.index, 1);
});

test("l'écart à la corde visée est signé : négatif quand on est trop bas", () => {
  const reading = nearestTarget(437, [440]);
  assert.ok(reading !== null);
  assert.ok(reading.cents < 0);
  assert.ok(Math.abs(reading.cents + 11.85) < 0.1);
});

test("sans corde à viser, il n'y a rien à dire — le cas du piano", () => {
  assert.equal(nearestTarget(440, []), null);
});

test("la médiane ignore la mesure aberrante", () => {
  assert.equal(median([440, 441, 220, 439, 440]), 440);
  assert.equal(median([]), null);
  assert.equal(median([100, 200]), 150);
});
