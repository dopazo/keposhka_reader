import { classLabels } from './labels';

/** Box [left, top, right, bottom]. */
export type Box = readonly [number, number, number, number];

/** A detected character. The list of detections is the source of truth of the translation. */
export interface Detection {
  /** Box normalized to [0, 1] over the working image. */
  box: Box;
  /** Class index (0-69), in the order of `classLabels`. */
  cls: number;
  /** Confidence 0-1 (1.0 if `edited`). */
  conf: number;
  /** true if the user changed the class. */
  edited?: boolean;
}

export const labelOf = (d: Detection): string => classLabels[d.cls] ?? '?';

/** Word: detection indices, left to right. */
export type Word = number[];
/** Line: words left to right. Lines are ordered top to bottom. */
export type TextLine = Word[];
