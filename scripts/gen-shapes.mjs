/**
 * Fabrique `lib/chord-shapes.ts` à partir de chords-db.
 *
 *   npm run shapes
 *
 * On élague : seulement les dix types d'accords qu'on affiche, et trois
 * positions par accord. On récupère les doigtés *et* les barrés — les déduire
 * nous-mêmes donnait des faux positifs (un Sol de ukulélé, 0232, se retrouvait
 * barré alors qu'il se joue à trois doigts).
 *
 * Le résultat est commité : ce script ne tourne que pour rafraîchir les données.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "https://raw.githubusercontent.com/tombatossals/chords-db/master/lib";

/** Nos types d'accords, et le suffixe sous lequel chords-db les range. */
const TYPES = {
  major: "major",
  minor: "minor",
  dim: "dim",
  dom7: "7",
  min7: "m7",
  maj7: "maj7",
  halfDim: "m7b5",
  dim7: "dim7",
  sus2: "sus2",
  sus4: "sus4",
  aug: "aug",
  sixth: "6",
};

const MAX_POSITIONS = 3;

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

  const byPitch = {};
  for (const [key, entries] of Object.entries(database.chords)) {
    const byType = {};
    for (const [ours, theirs] of Object.entries(TYPES)) {
      const entry = entries.find((chord) => chord.suffix === theirs);
      if (!entry) continue;
      const positions = entry.positions.slice(0, MAX_POSITIONS).map(flatten);
      if (positions.length > 0) byType[ours] = positions;
    }
    byPitch[pitchClassOf(key)] = byType;
  }

  // Les douze hauteurs doivent être couvertes, sans quoi des accords manqueront
  // silencieusement dans l'app.
  for (let pitch = 0; pitch < 12; pitch++) {
    const found = Object.keys(byPitch[pitch] ?? {}).length;
    const expected = Object.keys(TYPES).length;
    if (found < expected) {
      throw new Error(
        `${instrument}, hauteur ${pitch} : ${found}/${expected} types d'accords`,
      );
    }
  }

  shapes[instrument] = byPitch;
  const count = Object.values(byPitch).reduce(
    (total, types) =>
      total + Object.values(types).reduce((sum, list) => sum + list.length, 0),
    0,
  );
  console.log(`✓ ${instrument} : ${count} doigtés`);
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
