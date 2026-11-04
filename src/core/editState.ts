import type { Detection } from './types';

/**
 * Editing state of a translation. Immutable: every action returns a new state. The detection list is the single source
 * of truth; the stacks hold full snapshots (one array of references per edit) and are not persisted.
 */
export interface EditState {
  readonly detections: readonly Detection[];
  readonly selectedIndex: number | null;
  readonly undo: readonly (readonly Detection[])[];
  readonly redo: readonly (readonly Detection[])[];
}

export const initialEdit = (detections: readonly Detection[]): EditState => ({
  detections,
  selectedIndex: null,
  undo: [],
  redo: [],
});

export const canUndo = (s: EditState): boolean => s.undo.length > 0;
export const canRedo = (s: EditState): boolean => s.redo.length > 0;

/** Selects a character; selecting the same one again (or `null`) deselects. */
export function select(s: EditState, index: number | null): EditState {
  return { ...s, selectedIndex: index === s.selectedIndex ? null : index };
}

/**
 * Assigns `cls` to the selected character: it becomes edited with confidence 1.0 and is deselected. Confirming the
 * same class also counts as an edit (the user verified it). Clears the redo stack.
 */
export function reclassify(s: EditState, cls: number): EditState {
  const i = s.selectedIndex;
  if (i === null || !s.detections[i]) return s;
  const next = s.detections.slice();
  next[i] = { ...s.detections[i]!, cls, conf: 1, edited: true };
  return { detections: next, selectedIndex: null, undo: [...s.undo, s.detections], redo: [] };
}

export function undoLast(s: EditState): EditState {
  if (!canUndo(s)) return s;
  return {
    detections: s.undo[s.undo.length - 1]!,
    selectedIndex: null,
    undo: s.undo.slice(0, -1),
    redo: [...s.redo, s.detections],
  };
}

export function redoLast(s: EditState): EditState {
  if (!canRedo(s)) return s;
  return {
    detections: s.redo[s.redo.length - 1]!,
    selectedIndex: null,
    undo: [...s.undo, s.detections],
    redo: s.redo.slice(0, -1),
  };
}
