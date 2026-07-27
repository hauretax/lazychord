import { Fretboard } from "@/components/Fretboard.tsx";
import { Keyboard } from "@/components/Keyboard.tsx";
import { SaxChart } from "@/components/SaxChart.tsx";
import type { Instrument } from "@/lib/instruments.ts";
import { shapesFor, type Shape } from "@/lib/shapes.ts";
import { chordNotes, type ChordType, type Note } from "@/lib/theory.ts";

export interface ChordDiagramProps {
  instrument: Instrument;
  root: Note;
  type: ChordType;
  /** Le doigté à dessiner, quand on veut une position précise. */
  shape?: Shape;
  label: string;
}

/**
 * L'accord, dessiné comme l'instrument le demande : un manche pour les cordes,
 * un clavier pour le piano, une suite de doigtés pour un vent.
 *
 * Le clavier ne consulte rien : un accord au piano, ce sont ses notes. Un
 * saxophone non plus, mais pour une autre raison — il ne peut pas plaquer un
 * accord du tout. Lui montrer un diagramme serait lui promettre un geste qui
 * n'existe pas : on lui montre l'arpège, c'est-à-dire ce qu'il jouera vraiment.
 */
export function ChordDiagram({
  instrument,
  root,
  type,
  shape,
  label,
}: ChordDiagramProps) {
  if (instrument.kind === "keyboard") {
    return (
      <Keyboard notes={chordNotes(root, type)} root={root} label={label} />
    );
  }

  // Avant `shapesFor`, qui n'a rien à dire ici : aucune grille de doigtés ne
  // concerne un vent, et les trente-neuf types passent donc tous.
  if (instrument.kind === "wind") {
    return (
      <SaxChart
        notes={chordNotes(root, type)}
        transpose={instrument.transpose ?? 0}
      />
    );
  }

  const board = shape ?? shapesFor(instrument, root, type)[0];
  if (!board) return <p className="card__empty">Pas de doigté connu</p>;

  return <Fretboard instrument={instrument} shape={board} label={label} />;
}
