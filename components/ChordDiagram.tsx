import { Fretboard } from "@/components/Fretboard.tsx";
import { Keyboard } from "@/components/Keyboard.tsx";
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
 * un clavier pour le piano.
 *
 * Le clavier ne consulte rien : un accord au piano, ce sont ses notes.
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

  const board = shape ?? shapesFor(instrument, root, type)[0];
  if (!board) return <p className="card__empty">Pas de doigté connu</p>;

  return <Fretboard instrument={instrument} shape={board} label={label} />;
}
