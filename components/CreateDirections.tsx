"use client";

import {
  byMove,
  directionsFrom,
  type ChordRef,
  type Direction,
} from "@/lib/create.ts";
import { frenchName, type ChordSize, type Note } from "@/lib/theory.ts";

export interface CreateDirectionsProps {
  tonic: Note;
  /** L'accord d'où l'on part, ou `null` sur une grille blanche. */
  from: ChordRef | null;
  size: ChordSize;
  onChoose: (direction: Direction) => void;
}

/**
 * Où aller ensuite — et pourquoi.
 *
 * Chaque destination porte sa raison : sans elle, ce ne serait qu'une liste
 * d'accords de plus, et l'app en montre déjà trois. Les familles sortent de la
 * plus attestée à la plus aventureuse, et un accord qui n'est pas dans la
 * tonalité le dit sur son propre bouton — jamais dans une note de bas de page.
 */
export function CreateDirections({
  tonic,
  from,
  size,
  onChoose,
}: CreateDirectionsProps) {
  const groups = byMove(directionsFrom(tonic, from, { size }));

  return (
    <div className="create__moves">
      {groups.map(({ move, directions }) => (
        <section key={move.id} className="create__move">
          <h4 className="create__movename">{move.label}</h4>
          <p className="create__movewhat">{move.what}</p>
          <ul className="create__dirlist">
            {directions.map((direction) => (
              <li key={`${direction.root}-${direction.type.id}`}>
                <button
                  type="button"
                  className="create__direction"
                  data-role={direction.role}
                  data-outside={!direction.diatonic || undefined}
                  aria-label={`Ajouter ${frenchName(direction.root)} ${direction.type.label.toLowerCase()}`}
                  onClick={() => onChoose(direction)}
                >
                  <span className="create__dirhead">
                    <span className="create__dirsymbol">
                      {direction.symbol}
                    </span>
                    <span className="create__dirfigure">
                      {direction.figure}
                    </span>
                    {!direction.diatonic && (
                      <span className="create__dirout">hors tonalité</span>
                    )}
                  </span>
                  <span className="create__dirwhat">{direction.what}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
