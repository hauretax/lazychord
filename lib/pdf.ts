/**
 * Un écrivain de PDF, à la main.
 *
 * Le format paraît impressionnant et ne l'est pas : c'est du texte, une liste
 * d'objets numérotés, et une table qui dit à quel octet chacun commence. Les
 * quatorze polices « de base » (Courier, Helvetica, Times…) sont garanties
 * présentes dans tout lecteur, donc il n'y a **rien à embarquer** — ni fichier
 * de police, ni bibliothèque de plusieurs centaines de kilo-octets pour une app
 * qui doit s'installer et tourner hors-ligne.
 *
 * Deux contraintes gouvernent le fichier :
 *
 * 1. **Les décalages doivent être exacts.** La table de références croisées
 *    donne la position en *octets* de chaque objet ; une erreur d'un seul octet
 *    et le lecteur refuse le document. On construit donc tout en Latin-1, un
 *    caractère valant un octet, ce qui rend la longueur d'une chaîne égale à sa
 *    taille réelle.
 * 2. **L'origine est en bas à gauche.** C'est la convention du PostScript dont
 *    le PDF descend, et elle est contre-intuitive pour qui met en page. Les
 *    fonctions publiques prennent donc des coordonnées comptées **depuis le
 *    haut**, et le retournement se fait ici, une fois.
 */

/** A4 en points typographiques : 72 points par pouce. */
export const PAGE_WIDTH = 595;
export const PAGE_HEIGHT = 842;

export type PdfFont = "mono" | "sans" | "sans-bold";

/** La largeur d'un caractère, en fraction du corps. */
const ADVANCE: Record<PdfFont, number> = {
  // Courier est à chasse fixe, et c'est tout l'intérêt pour une tablature :
  // les colonnes s'alignent d'elles-mêmes, sans avoir à mesurer quoi que ce soit.
  mono: 0.6,
  // Helvetica est proportionnelle ; 0,5 est une moyenne honnête, suffisante
  // pour centrer un titre à quelques points près.
  sans: 0.5,
  "sans-bold": 0.55,
};

const FONT_NAMES: Record<PdfFont, string> = {
  mono: "Courier",
  sans: "Helvetica",
  "sans-bold": "Helvetica-Bold",
};

const FONT_KEYS: Record<PdfFont, string> = {
  mono: "F1",
  sans: "F2",
  "sans-bold": "F3",
};

export type PdfItem =
  | {
      kind: "text";
      /** Depuis le bord gauche, en points. */
      x: number;
      /** Depuis le **haut** de la page, en points. */
      y: number;
      size: number;
      font: PdfFont;
      text: string;
      /** Un gris de 0 (noir) à 1 (blanc). */
      grey?: number;
    }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width?: number;
      grey?: number;
    };

export interface PdfPage {
  items: PdfItem[];
}

/** La largeur d'un texte, en points. */
export function textWidth(text: string, size: number, font: PdfFont): number {
  return text.length * size * ADVANCE[font];
}

/**
 * Le texte, en Latin-1.
 *
 * Les polices de base se lisent en `WinAnsiEncoding`, qui couvre le français
 * mais ignore les signes musicaux : ♯ et ♭ n'y existent pas. On les remplace
 * par `#` et `b`, ce qui est de toute façon l'usage sur une grille d'accords
 * imprimée. Tout le reste hors table devient un point d'interrogation plutôt
 * qu'un octet invalide qui casserait le fichier entier.
 */
function latin1(text: string): string {
  let out = "";
  for (const char of text) {
    const mapped =
      char === "♯"
        ? "#"
        : char === "♭"
          ? "b"
          : char === "♮"
            ? "n"
            : char === "—" || char === "–"
              ? "-"
              : char === "’"
                ? "'"
                : char === "«" || char === "»"
                  ? '"'
                  : char;

    for (const piece of mapped) {
      const code = piece.codePointAt(0) ?? 63;
      out += code < 256 ? String.fromCharCode(code) : "?";
    }
  }
  return out;
}

/** Échappe ce qui ne peut pas apparaître nu dans une chaîne PDF. */
function escape(text: string): string {
  return latin1(text).replace(/[\\()]/g, (match) => `\\${match}`);
}

function round(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function contentOf(page: PdfPage): string {
  const parts: string[] = [];
  let grey: number | null = null;

  for (const item of page.items) {
    const wanted = item.grey ?? 0;

    if (item.kind === "line") {
      // L'état graphique est global au flux : on ne réécrit la couleur que
      // lorsqu'elle change, sinon le fichier double de taille pour rien.
      if (grey !== wanted) {
        parts.push(`${round(wanted)} G`);
        grey = wanted;
      }
      parts.push(
        `${round(item.width ?? 0.6)} w`,
        `${round(item.x1)} ${round(PAGE_HEIGHT - item.y1)} m`,
        `${round(item.x2)} ${round(PAGE_HEIGHT - item.y2)} l`,
        "S",
      );
      continue;
    }

    if (grey !== wanted) {
      parts.push(`${round(wanted)} g`);
      grey = wanted;
    }
    parts.push(
      "BT",
      `/${FONT_KEYS[item.font]} ${round(item.size)} Tf`,
      `${round(item.x)} ${round(PAGE_HEIGHT - item.y)} Td`,
      `(${escape(item.text)}) Tj`,
      "ET",
    );
  }

  return parts.join("\n");
}

/**
 * Le document, prêt à être téléchargé.
 *
 * Les objets sont écrits à la file, leurs décalages relevés au passage, et la
 * table de références croisées les récapitule à la fin — c'est elle qui permet
 * à un lecteur d'ouvrir la page 40 sans lire les trente-neuf premières.
 */
export function buildPdf(pages: PdfPage[], title: string): Uint8Array {
  const used = pages.length > 0 ? pages : [{ items: [] }];

  // 1 catalogue, 1 arbre de pages, 3 polices, puis 2 objets par page.
  const FIRST_PAGE = 6;
  const pageIds = used.map((_, index) => FIRST_PAGE + index * 2);

  const objects: string[] = [];
  const add = (body: string) => objects.push(body);

  add(`<< /Type /Catalog /Pages 2 0 R >>`);
  add(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${used.length} >>`,
  );
  for (const font of ["mono", "sans", "sans-bold"] as PdfFont[]) {
    add(
      `<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_NAMES[font]} /Encoding /WinAnsiEncoding >>`,
    );
  }

  used.forEach((page, index) => {
    const content = contentOf(page);
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> ` +
        `/Contents ${pageIds[index] + 1} 0 R >>`,
    );
    add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];

  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    out += `${offset.toString().padStart(10, "0")} 00000 n \n`;
  }
  out +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ` +
    `/Info << /Title (${escape(title)}) /Producer (Harmonia) >> >>\n` +
    `startxref\n${xref}\n%%EOF\n`;

  // Chaque caractère vaut un octet : c'est ce que garantit `latin1`, et c'est
  // ce qui rend les décalages relevés plus haut exacts.
  return Uint8Array.from(out, (char) => char.charCodeAt(0) & 0xff);
}
