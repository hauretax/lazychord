/**
 * Les enchaînements d'accords les plus courants.
 *
 * Ils sont écrits en **degrés**, pas en notes : c'est tout l'intérêt du
 * chiffrage romain. `ii–V–I` décrit le même mouvement dans les douze tonalités,
 * il suffit de le relire dans celle qu'on veut.
 */
export interface Progression {
  name: string;
  /** Les degrés parcourus, de 0 (le I) à 6 (le vii°). */
  degrees: number[];
  what: string;
}

export const PROGRESSIONS: Progression[] = [
  {
    name: "ii – V – I",
    degrees: [1, 4, 0],
    what: "La cadence du jazz. On s'éloigne, on tend, on rentre.",
  },
  {
    name: "I – V – vi – IV",
    degrees: [0, 4, 5, 3],
    what: "La progression pop, celle d'une bonne moitié des tubes.",
  },
  {
    name: "I – vi – ii – V",
    degrees: [0, 5, 1, 4],
    what: "L'anatole : elle reboucle sur elle-même, on peut tourner sans fin.",
  },
  {
    name: "I – IV – V – I",
    degrees: [0, 3, 4, 0],
    what: "La cadence parfaite : le socle du folk, du blues et du reste.",
  },
  {
    name: "vi – IV – I – V",
    degrees: [5, 3, 0, 4],
    what: "La même que la pop, mais démarrée sur le mineur : plus mélancolique.",
  },
  {
    name: "I – IV",
    degrees: [0, 3],
    what: "Deux accords de repos qui se répondent. Ça flotte, sans jamais tirer.",
  },
  {
    name: "I – iii – IV – V",
    degrees: [0, 2, 3, 4],
    what: "On s'éloigne pas à pas, et la tension arrive tout au bout.",
  },
];

/** Celles où l'accord qu'on tient a un rôle à jouer. */
export function progressionsUsing(degree: number): Progression[] {
  return PROGRESSIONS.filter((progression) =>
    progression.degrees.includes(degree),
  );
}
