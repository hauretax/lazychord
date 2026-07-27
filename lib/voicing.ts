/**
 * Le choix de la position : ce qui fait qu'une suite d'accords s'enchaîne.
 *
 * Un accord n'est pas qu'un jeu de notes, c'est un jeu de notes **posé quelque
 * part**. Do–Mi–Sol et Sol–Do–Mi sont le même accord et ne s'enchaînent pas du
 * tout de la même façon avec ce qui précède.
 *
 * Jusqu'ici l'app prenait toujours la première position venue. Un Do puis un
 * Sol sautaient donc d'un bout du manche à l'autre, et l'oreille entendait deux
 * accords sans rapport plutôt qu'un mouvement. C'est le défaut le plus audible
 * d'une grille qui se joue toute seule, et il n'a rien à voir avec le timbre :
 * on peut avoir le plus beau son du monde et enchaîner comme un robot.
 *
 * La règle que suivent les musiciens sans y penser : **on garde ce qui peut
 * être gardé, on bouge le reste le moins possible.** Une note commune à deux
 * accords ne se rejoue pas ailleurs ; les autres rejoignent leur voisine la
 * plus proche. C'est la conduite des voix, et elle se calcule.
 */

/**
 * Ce que la main doit parcourir pour passer d'une position à l'autre, en
 * demi-tons.
 *
 * Chaque note d'arrivée compte la distance à la note de départ la plus proche :
 * une note commune coûte donc zéro, ce qui est exactement le comportement
 * voulu. On divise par le nombre de notes pour ne pas favoriser les positions
 * pauvres — sans quoi un accord à trois cordes gagnerait toujours contre le
 * même à six, non parce qu'il s'enchaîne mieux mais parce qu'il a moins de
 * notes à déplacer.
 */
export function travel(from: number[], to: number[]): number {
  if (from.length === 0 || to.length === 0) return 0;

  let total = 0;
  for (const target of to) {
    let closest = Infinity;
    for (const source of from) {
      const gap = Math.abs(target - source);
      if (gap < closest) closest = gap;
    }
    total += closest;
  }
  return total / to.length;
}

/**
 * La position la plus proche de celle qu'on vient de jouer.
 *
 * À égalité, la première l'emporte : les positions arrivent de la plus courante
 * à la moins évidente, et un doigté d'usage vaut mieux qu'un doigté exotique
 * qui ne bouge pas d'un demi-ton de moins.
 *
 * Sans accord précédent, on prend la première — c'est le début du morceau, il
 * n'y a rien à enchaîner.
 */
export function nearestVoicing(
  candidates: number[][],
  previous: number[] | null,
): number[] {
  const usable = candidates.filter((candidate) => candidate.length > 0);
  if (usable.length === 0) return [];
  if (!previous || previous.length === 0) return usable[0];

  let best = usable[0];
  let shortest = travel(previous, usable[0]);

  for (let i = 1; i < usable.length; i++) {
    const distance = travel(previous, usable[i]);
    if (distance < shortest - 0.001) {
      shortest = distance;
      best = usable[i];
    }
  }

  return best;
}

/** L'écart, en demi-tons, entre la note la plus grave et la plus aiguë. */
function spread(pitches: number[]): number {
  return Math.max(...pitches) - Math.min(...pitches);
}

/**
 * Les renversements d'un accord : les mêmes notes, la basse changée.
 *
 * C'est la version clavier de la même idée. Un piano n'a pas de doigtés
 * imposés — il peut poser l'accord où il veut, et c'est précisément pour ça
 * qu'il sonnait le plus mécanique : chaque accord repartait de sa fondamentale,
 * la main sautant à chaque changement.
 *
 * On monte la note la plus grave d'une octave, autant de fois qu'il y a de
 * notes, et on écarte les renversements qui s'étalent trop : au-delà d'une
 * douzième, ce n'est plus une main mais deux.
 */
export function inversions(pitches: number[]): number[][] {
  if (pitches.length === 0) return [];

  const sorted = [...pitches].sort((a, b) => a - b);
  const all: number[][] = [sorted];

  let current = sorted;
  for (let i = 1; i < sorted.length; i++) {
    const [lowest, ...rest] = current;
    current = [...rest, lowest + 12];
    all.push(current);
  }

  // Une octave plus bas et une octave plus haut : l'accord doit pouvoir suivre
  // une mélodie qui descend sans être cloué à son registre de départ.
  const shifted = all.flatMap((voicing) => [
    voicing,
    voicing.map((pitch) => pitch - 12),
  ]);

  const playable = shifted.filter(
    (voicing) =>
      spread(voicing) <= 19 &&
      Math.min(...voicing) >= 36 &&
      Math.max(...voicing) <= 84,
  );

  return playable.length > 0 ? playable : [sorted];
}
