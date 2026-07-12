/**
 * Fabrique les icônes de la PWA à partir d'un seul dessin : une roue à douze
 * crans dont celui de midi est allumé, comme dans l'app.
 *
 *   npm run icons
 *
 * Les PNG sont commités : ce script ne tourne que si le dessin change.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICONS = join(ROOT, "public", "icons");

const BG = "#0f1115";
const RING = "#1e222b";
const ACCENT = "#4dd4ac";

const SIZE = 512;
const CENTER = SIZE / 2;
const SEGMENTS = 12;
const STEP = 360 / SEGMENTS;

function polar(radius, degrees) {
  const radians = (degrees * Math.PI) / 180;
  return [
    CENTER + radius * Math.sin(radians),
    CENTER - radius * Math.cos(radians),
  ];
}

function sectorPath(innerRadius, outerRadius, startAngle, endAngle) {
  const [x1, y1] = polar(outerRadius, startAngle);
  const [x2, y2] = polar(outerRadius, endAngle);
  const [x3, y3] = polar(innerRadius, endAngle);
  const [x4, y4] = polar(innerRadius, startAngle);
  return [
    `M ${x1} ${y1}`,
    `A ${outerRadius} ${outerRadius} 0 0 1 ${x2} ${y2}`,
    `L ${x3} ${y3}`,
    `A ${innerRadius} ${innerRadius} 0 0 0 ${x4} ${y4}`,
    "Z",
  ].join(" ");
}

/**
 * `padding` réserve la marge que réclament les icônes « maskable » : Android
 * peut rogner jusqu'à 20 % de chaque bord pour épouser la forme du lanceur.
 */
function drawIcon({ padding = 0 } = {}) {
  const outer = (CENTER - 24) * (1 - padding);
  const inner = outer * 0.58;

  const segments = Array.from({ length: SEGMENTS }, (_, index) => {
    const angle = STEP * index;
    const path = sectorPath(inner, outer, angle - STEP / 2 + 1.6, angle + STEP / 2 - 1.6);
    const fill = index === 0 ? ACCENT : RING;
    return `<path d="${path}" fill="${fill}" />`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="${BG}" />
  ${segments}
  <circle cx="${CENTER}" cy="${CENTER}" r="${inner * 0.42}" fill="${ACCENT}" opacity="0.18" />
</svg>`;
}

const icon = drawIcon();
const maskable = drawIcon({ padding: 0.22 });

await mkdir(ICONS, { recursive: true });
await writeFile(join(ROOT, "public", "icon.svg"), icon);

const outputs = [
  { svg: icon, size: 192, name: "icon-192.png" },
  { svg: icon, size: 512, name: "icon-512.png" },
  { svg: icon, size: 180, name: "apple-touch-icon.png" },
  { svg: maskable, size: 512, name: "maskable-512.png" },
];

for (const { svg, size, name } of outputs) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(ICONS, name));
  console.log(`✓ icons/${name}`);
}
