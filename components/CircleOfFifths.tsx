"use client";

import { useEffect, useRef, useState } from "react";

import {
  CIRCLE,
  describeSignature,
  diatonicChords,
  formatNote,
  frenchName,
  type Chord,
  type CirclePosition,
} from "@/lib/theory.ts";

const SIZE = 460;
const CENTER = SIZE / 2;

/** Les trois anneaux : majeurs à l'extérieur, mineurs relatifs, puis diminués. */
const R_OUTER = 205;
const R_MAJOR_IN = 162;
const R_MINOR_IN = 122;
const R_DIM_IN = 86;

const R_LABEL_MAJOR = (R_OUTER + R_MAJOR_IN) / 2;
const R_LABEL_MINOR = (R_MAJOR_IN + R_MINOR_IN) / 2;
const R_LABEL_DIM = (R_MINOR_IN + R_DIM_IN) / 2;

const STEP = 360 / CIRCLE.length;

/**
 * Le degré que chaque cran occupe une fois la tonique ramenée en haut, donné
 * par sa distance à celle-ci : une quinte au-dessus se trouve le V, une quinte
 * en dessous le IV. C'est vrai dans toutes les tonalités — d'où l'intérêt de
 * faire tourner la roue plutôt que de déplacer les repères.
 *
 * Les sept accords de la tonalité se rangent ainsi dans le bloc du haut : les
 * trois majeurs (IV I V), les trois mineurs juste en dessous (ii vi iii), et le
 * diminué au centre, sous la tonique.
 */
const OUTER_DEGREE: Record<number, number> = { 0: 0, 1: 4, 11: 3 };
const INNER_DEGREE: Record<number, number> = { 0: 5, 1: 2, 11: 1 };
const DIM_DEGREE: Record<number, number> = { 0: 6 };

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Coordonnées d'un point, l'angle étant compté dans le sens horaire depuis midi. */
function polar(radius: number, degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [
    CENTER + radius * Math.sin(radians),
    CENTER - radius * Math.cos(radians),
  ];
}

/** Le contour d'un secteur d'anneau, entre deux rayons et deux angles. */
function sectorPath(
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
): string {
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

export interface CircleOfFifthsProps {
  selectedIndex: number;
  /** Les crans du bas du cercle dont on affiche l'orthographe enharmonique. */
  useEnharmonic: Record<number, boolean>;
  onSelect: (index: number) => void;
}

export function CircleOfFifths({
  selectedIndex,
  useEnharmonic,
  onSelect,
}: CircleOfFifthsProps) {
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);

  // La rotation s'accumule au lieu d'être recalculée à zéro : on prend toujours
  // le chemin le plus court, donc passer de Fa (cran 11) à Do (cran 0) avance
  // d'un cran vers la droite au lieu de dérouler onze crans vers la gauche.
  useEffect(() => {
    const target = -STEP * selectedIndex;
    const shortest = mod(target - rotationRef.current + 180, 360) - 180;
    rotationRef.current += shortest;
    setRotation(rotationRef.current);
  }, [selectedIndex]);

  const selected = CIRCLE[selectedIndex];
  const tonic = spell(selected, useEnharmonic[selectedIndex]).major;
  const chords = diatonicChords(tonic);

  return (
    <svg
      className="wheel"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="group"
      aria-label="Cercle des quintes"
    >
      {/* Le repère de la tonique, fixe à midi : c'est la roue qui vient à lui. */}
      <path className="wheel__pointer" d={`M ${CENTER} 22 l -9 -14 l 18 0 Z`} />

      <g
        className="wheel__ring"
        style={{ transform: `rotate(${rotation}deg)` }}
        aria-hidden={false}
      >
        {CIRCLE.map((position) => (
          <Sector
            key={position.index}
            position={position}
            offset={mod(position.index - selectedIndex, 12)}
            chords={chords}
            rotation={rotation}
            enharmonic={Boolean(useEnharmonic[position.index])}
            selected={position.index === selectedIndex}
            onSelect={onSelect}
          />
        ))}
      </g>

      <circle className="wheel__hub" cx={CENTER} cy={CENTER} r={R_DIM_IN - 5} />
      <text className="wheel__tonic" x={CENTER} y={CENTER - 12}>
        {formatNote(tonic)}
      </text>
      <text className="wheel__mode" x={CENTER} y={CENTER + 16}>
        majeur
      </text>
      <text className="wheel__signature" x={CENTER} y={CENTER + 42}>
        {describeSignature(tonic)}
      </text>
    </svg>
  );
}

interface SectorProps {
  position: CirclePosition;
  offset: number;
  /** Les sept accords de la tonalité sélectionnée. */
  chords: Chord[];
  rotation: number;
  enharmonic: boolean;
  selected: boolean;
  onSelect: (index: number) => void;
}

function Sector({
  position,
  offset,
  chords,
  rotation,
  enharmonic,
  selected,
  onSelect,
}: SectorProps) {
  const angle = STEP * position.index;
  const start = angle - STEP / 2;
  const end = angle + STEP / 2;

  const { major, minor } = spell(position, enharmonic);

  // Un cran qui entre dans la tonalité en épouse l'orthographe : en Fa♯ majeur,
  // le cran de la dominante s'écrit Do♯ et non Ré♭, sinon la roue contredirait
  // la gamme. Les crans hors tonalité gardent leur nom d'usage.
  const majorChord = chordAt(chords, OUTER_DEGREE[offset]);
  const minorChord = chordAt(chords, INNER_DEGREE[offset]);
  const dimChord = chordAt(chords, DIM_DEGREE[offset]);

  // L'anneau des diminués porte, à chaque cran, la sensible de la tonalité
  // inscrite en face : sous Do on lit Si°, sous Sol on lit Fa♯°. La tonique une
  // fois en haut, le vii° de la tonalité tombe donc pile sous elle.
  const dimRoot = dimChord ? dimChord.root : diatonicChords(major)[6].root;

  const majorName = formatNote(majorChord ? majorChord.root : major);
  const minorName = `${formatNote(minorChord ? minorChord.root : minor)}m`;
  const dimName = `${formatNote(dimRoot)}°`;

  // Le libellé annonce la tonalité que le clic sélectionne — pas l'accord
  // affiché : le cran de la sensible montre « E♯ » en Fa♯ majeur, mais cliquer
  // dessus mène bien en Fa majeur.
  const label = [
    `${frenchName(major)} majeur`,
    describeSignature(major),
    majorChord ? `degré ${majorChord.roman}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <g
      className="sector"
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      onClick={() => onSelect(position.index)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(position.index);
        }
      }}
    >
      <path
        className="sector__major"
        data-degree={majorChord?.roman}
        d={sectorPath(R_MAJOR_IN, R_OUTER, start, end)}
      />
      <path
        className="sector__minor"
        data-degree={minorChord?.roman}
        d={sectorPath(R_MINOR_IN, R_MAJOR_IN, start, end)}
      />
      <path
        className="sector__dim"
        data-degree={dimChord?.roman}
        d={sectorPath(R_DIM_IN, R_MINOR_IN, start, end)}
      />

      <Label
        radius={R_LABEL_MAJOR}
        angle={angle}
        rotation={rotation}
        text={majorName}
        degree={majorChord?.roman}
        // Seule la tonique a un secteur plein : son texte doit passer en négatif.
        inverted={majorChord?.roman === "I"}
        alternate={
          position.enharmonic &&
          formatNote(enharmonic ? position.major : position.enharmonic.major)
        }
      />
      <Label
        radius={R_LABEL_MINOR}
        angle={angle}
        rotation={rotation}
        small
        text={minorName}
        degree={minorChord?.roman}
        alternate={
          position.enharmonic &&
          `${formatNote(enharmonic ? position.minor : position.enharmonic.minor)}m`
        }
      />
      {/* L'anneau des diminués est le plus étroit : il ne porte que le nom de
          l'accord, et son degré quand la tonalité l'appelle. */}
      <Label
        radius={R_LABEL_DIM}
        angle={angle}
        rotation={rotation}
        tiny
        text={dimName}
        degree={dimChord?.roman}
      />
    </g>
  );
}

/** L'accord d'un degré, ou rien si le cran est hors de la tonalité. */
function chordAt(chords: Chord[], degree: number | undefined): Chord | undefined {
  return degree === undefined ? undefined : chords[degree];
}

interface LabelProps {
  radius: number;
  angle: number;
  rotation: number;
  text: string;
  /** L'anneau des mineurs relatifs. */
  small?: boolean;
  /** L'anneau des diminués, le plus étroit des trois. */
  tiny?: boolean;
  degree?: string;
  /** Le libellé repose sur un fond plein et doit s'écrire en négatif. */
  inverted?: boolean;
  /** L'autre orthographe, en bas du cercle : le G♭ de F♯. */
  alternate?: string | false;
}

function Label({
  radius,
  angle,
  rotation,
  text,
  small,
  tiny,
  degree,
  inverted,
  alternate,
}: LabelProps) {
  const [x, y] = polar(radius, angle);

  // Le degré prime sur l'enharmonie : dès que le cran entre dans la tonalité,
  // savoir qu'il joue le V est plus utile que de rappeler qu'il s'écrit aussi G♭.
  const subtitle = degree
    ? { text: degree, className: "sector__degree" }
    : alternate
      ? { text: alternate, className: "sector__alternate" }
      : null;

  // Les deux lignes se resserrent dans l'anneau des diminués, faute de place.
  const gap = tiny ? 11 : 16;
  const shift = subtitle ? -gap / 2 : 0;
  const nameClass = tiny
    ? "sector__name sector__name--tiny"
    : small
      ? "sector__name sector__name--small"
      : "sector__name";

  return (
    // La roue tourne, pas les libellés : chacun se dévisse d'autant pour rester
    // lisible à l'horizontale, pendant l'animation comme à l'arrivée. Le
    // déplacement et la rotation passent par la même transformation CSS, sinon
    // les deux ne s'animent pas dans le même repère.
    <g
      className="sector__label"
      data-inverted={inverted || undefined}
      style={{ transform: `translate(${x}px, ${y}px) rotate(${-rotation}deg)` }}
    >
      <text className={nameClass} y={shift}>
        {text}
      </text>
      {subtitle ? (
        <text className={subtitle.className} y={shift + gap}>
          {subtitle.text}
        </text>
      ) : null}
    </g>
  );
}

/** L'orthographe active d'un cran : la principale, ou son enharmonie. */
function spell(
  position: CirclePosition,
  enharmonic: boolean,
): { major: string; minor: string } {
  return enharmonic && position.enharmonic
    ? position.enharmonic
    : { major: position.major, minor: position.minor };
}
