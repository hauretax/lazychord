/**
 * Le fichier de projet : sortir son travail du navigateur.
 *
 * Une composition rangée dans `localStorage` n'appartient pas vraiment à celui
 * qui l'a écrite. Elle disparaît avec un vidage de cache, ne suit pas d'un
 * téléphone à l'ordinateur, et ne s'envoie à personne. Un fichier, si.
 *
 * Le format est du JSON, et c'est un choix : il se lit à l'œil, se répare à la
 * main, et se relira encore dans dix ans. Un format binaire aurait été plus
 * court de rien du tout pour quelques chansons.
 *
 * ## Ce que ce fichier garde et que le MIDI perd
 *
 * Les paroles, les repères, les chiffrages de degrés, la tonalité dans laquelle
 * on a pensé le morceau, l'instrument de chaque ligne. Le MIDI ne sait dire
 * aucune de ces choses — il est fait pour aller ailleurs, pas pour revenir.
 * C'est pourquoi les deux existent côte à côte plutôt que l'un à la place de
 * l'autre.
 */
import {
  FORMAT,
  parseComposition,
  toStored,
  type Composition,
} from "./composition.ts";

/** Ce qui identifie nos fichiers, pour refuser poliment ceux des autres. */
const MARK = "harmonia";

export interface ProjectFile {
  compositions: Composition[];
  /** Ce qui a été refusé en chemin, pour pouvoir le dire. */
  skipped: number;
}

/**
 * Le nom du fichier proposé au téléchargement.
 *
 * On part du nom que l'utilisateur a donné à sa composition : retrouver
 * « harmonia-3.json » six mois plus tard ne dit rien, « ma-chanson.json » si.
 */
export function fileName(title: string, extension: string): string {
  const clean = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  return `${clean || "harmonia"}.${extension}`;
}

/** Une ou plusieurs compositions, prêtes à être écrites sur le disque. */
export function toProjectFile(compositions: Composition[]): string {
  return JSON.stringify(
    {
      // Le nom de l'app et la version du format en tête : c'est ce qui permet
      // de reconnaître le fichier sans se fier à son extension, que
      // l'utilisateur a le droit de changer.
      app: MARK,
      version: FORMAT,
      compositions: compositions.map(toStored),
    },
    null,
    2,
  );
}

/**
 * Relire un fichier de projet, sans jamais lever d'exception.
 *
 * Même règle que partout ailleurs : un fichier illisible rend `null` et l'app
 * le dit ; un fichier lisible dont *une* composition est abîmée rend les
 * autres. Perdre trois chansons parce que la quatrième est corrompue serait
 * une punition sans rapport avec la faute.
 *
 * On accepte aussi un fichier qui ne contiendrait qu'une seule composition,
 * sans enveloppe : c'est la forme la plus probable d'un fichier bricolé à la
 * main, et la refuser n'apporterait rien.
 */
export function parseProjectFile(text: string): ProjectFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }

  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;

  const list = Array.isArray(record.compositions)
    ? record.compositions
    : [record];

  const compositions: Composition[] = [];
  let skipped = 0;

  for (const entry of list) {
    const parsed = parseComposition(entry);
    if (parsed) compositions.push(parsed);
    else skipped++;
  }

  if (compositions.length === 0) return null;
  return { compositions, skipped };
}
