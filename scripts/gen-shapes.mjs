/**
 * Fabrique `lib/chord-shapes.ts` à partir de chords-db.
 *
 *   npm run shapes
 *
 * On élague, on récupère les barrés (les déduire nous-mêmes donnait des faux
 * positifs : un Sol de ukulélé, 0232, se retrouvait barré alors qu'il se joue à
 * trois doigts) — et surtout **on vérifie chaque doigté**.
 *
 * Car la base ment, parfois. Son Si♭ m7 de guitare joue un La m7 ; son Si m(add9)
 * de ukulélé est une copie du La m(add9). Sur les triades et les septièmes les
 * erreurs sont rares, mais elles existent, et elles sont invisibles à l'œil : un
 * diagramme faux ressemble en tout point à un diagramme juste.
 *
 * On calcule donc, pour chaque doigté, les notes qu'il fait réellement sonner, et
 * on écarte tout ce qui joue une note étrangère à l'accord. Un accord manquant
 * vaut mieux qu'un accord faux : l'app dit « pas de doigté connu », elle ne fait
 * pas jouer un mensonge.
 *
 * Le résultat est commité : ce script ne tourne que pour rafraîchir les données.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { CHORD_TYPES } from "../lib/theory.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "https://raw.githubusercontent.com/tombatossals/chords-db/master/lib";

/** L'accordage sur lequel chords-db a établi ses doigtés, en notes MIDI. */
const TUNINGS = {
  ukulele: [67, 60, 64, 69], // sol4 do4 mi4 la4
  guitar: [40, 45, 50, 55, 59, 64], // mi2 la2 ré3 sol3 si3 mi4
};

/** Nos types d'accords, et le suffixe sous lequel chords-db les range. */
/**
 * Nos identifiants d'accords -> les suffixes de chords-db.
 *
 * Trente-neuf types, tous présents dans la base pour les deux instruments et
 * les douze fondamentales — la vérification en fin de script y veille.
 */
const TYPES = {
  major: "major",
  minor: "minor",
  dim: "dim",
  aug: "aug",

  maj7: "maj7",
  min7: "m7",
  dom7: "7",
  halfDim: "m7b5",
  dim7: "dim7",
  mmaj7: "mmaj7",

  sixth: "6",
  m6: "m6",
  sixNine: "69",
  m69: "m69",

  sus2: "sus2",
  sus4: "sus4",
  "7sus4": "7sus4",

  add9: "add9",
  madd9: "madd9",
  9: "9",
  m9: "m9",
  maj9: "maj9",
  mmaj9: "mmaj9",
  11: "11",
  m11: "m11",
  maj11: "maj11",
  mmaj11: "mmaj11",
  13: "13",
  maj13: "maj13",

  "7b5": "7b5",
  aug7: "aug7",
  "maj7b5": "maj7b5",
  "maj7#5": "maj7#5",
  mmaj7b5: "mmaj7b5",
  "7b9": "7b9",
  "7#9": "7#9",
  "9b5": "9b5",
  aug9: "aug9",
  "9#11": "9#11",
};

/*
 * On garde **tous** les doigtés vérifiés, et non les trois premiers.
 *
 * Trois, c'était le nombre d'à peu près : assez pour dire « il y en a
 * plusieurs », pas assez pour jouer un accord ailleurs qu'en bas du manche.
 * chords-db en donne jusqu'à sept, dont ceux du haut — et c'est précisément
 * ceux-là qu'on va chercher quand on veut le même accord en plus aigu. Les
 * couper revenait à décider à la place du joueur qu'il resterait au sillet.
 *
 * Le tri qui suit reste le même : ce qui joue une note étrangère est écarté,
 * quel que soit son rang. On élargit ce qu'on propose, pas ce qu'on croit.
 */

/**
 * Les deux jeux de données ne nomment pas leurs tonalités pareil : le ukulélé
 * écrit "Gb", la guitare "Fsharp". On passe donc par la hauteur, qui, elle, ne
 * dépend pas de l'orthographe — sans quoi deux fondamentales sur douze se
 * retrouvent sans le moindre accord.
 */
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pitchClassOf(name) {
  const normalized = name.replace("sharp", "#");
  let pitch = LETTER[normalized[0]];
  for (const char of normalized.slice(1)) {
    if (char === "#") pitch += 1;
    else if (char === "b") pitch -= 1;
    else throw new Error(`Tonalité illisible : ${name}`);
  }
  return ((pitch % 12) + 12) % 12;
}

/** chords-db compte les cases depuis `baseFret` ; on les remet en absolu. */
function flatten(position) {
  const absolute = (fret) =>
    fret < 0 ? -1 : fret === 0 ? 0 : fret + position.baseFret - 1;

  const shape = { f: position.frets.map(absolute) };
  const barres = (position.barres ?? []).map(absolute).filter((fret) => fret > 0);
  if (barres.length > 0) shape.b = barres;
  return shape;
}

const shapes = {};

for (const instrument of ["ukulele", "guitar"]) {
  const response = await fetch(`${SOURCE}/${instrument}.json`);
  if (!response.ok) {
    throw new Error(`${instrument}.json : HTTP ${response.status}`);
  }
  const database = await response.json();

  const open = TUNINGS[instrument];
  const byPitch = {};
  let rejetes = 0;

  for (const [key, entries] of Object.entries(database.chords)) {
    const root = pitchClassOf(key);
    const byType = {};

    for (const [ours, theirs] of Object.entries(TYPES)) {
      const entry = entries.find((chord) => chord.suffix === theirs);
      if (!entry) continue;

      const type = CHORD_TYPES.find((candidate) => candidate.id === ours);
      const attendues = new Set(
        type.intervals.map((interval) => (root + interval) % 12),
      );

      const positions = entry.positions
        .map(flatten)
        // Le contrôle qui compte : un doigté doit faire sonner les notes de son
        // accord, et rien d'autre. Ce qui joue une note étrangère est écarté.
        .filter((shape) =>
          shape.f.every(
            (fret, string) =>
              fret < 0 || attendues.has((open[string] + fret) % 12),
          ),
        );

      rejetes += entry.positions.length - positions.length;
      if (positions.length > 0) byType[ours] = positions;
    }

    byPitch[root] = byType;
  }

  // Les trous qui subsistent après le tri : un accord dont *tous* les doigtés
  // étaient faux. On les nomme, plutôt que de les laisser disparaître en silence.
  const trous = [];
  for (let pitch = 0; pitch < 12; pitch++) {
    for (const ours of Object.keys(TYPES)) {
      if (!byPitch[pitch]?.[ours]) trous.push(`${pitch}:${ours}`);
    }
  }

  shapes[instrument] = byPitch;
  const count = Object.values(byPitch).reduce(
    (total, types) =>
      total + Object.values(types).reduce((sum, list) => sum + list.length, 0),
    0,
  );
  console.log(
    `✓ ${instrument} : ${count} doigtés vérifiés, ${rejetes} écartés (faux)`,
  );
  if (trous.length > 0) {
    console.log(`  ⚠ ${trous.length} accords sans aucun doigté valide : ${trous.join(" ")}`);
  }
}

const header = `/**
 * Les doigtés, par instrument, par hauteur de fondamentale (0 = do), par type
 * d'accord.
 *
 * \`f\` donne la case de chaque corde (0 = à vide, -1 = étouffée) et \`b\` les
 * cases réellement barrées.
 *
 * Indexer par hauteur et non par nom permet au Mi♯ de Fa♯ majeur de retomber
 * sur les formes de Fa : c'est la même note sous les doigts.
 *
 * Données issues de chords-db (https://github.com/tombatossals/chords-db),
 * licence MIT. Fichier généré par \`npm run shapes\` — ne pas éditer à la main.
 */
export interface RawShape {
  f: number[];
  b?: number[];
}

export type ChordShapes = Record<string, Record<number, Record<string, RawShape[]>>>;

export const SHAPES: ChordShapes = `;

writeFileSync(
  join(ROOT, "lib", "chord-shapes.ts"),
  header + JSON.stringify(shapes) + ";\n",
);
console.log("✓ lib/chord-shapes.ts");
