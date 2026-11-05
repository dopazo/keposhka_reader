import { highConfidence, lowConfidence } from './confidence';
import { spokenLabel } from './labels';
import { labelOf, type Detection } from './types';

/** How sure the model is, in words: "corrected", "high confidence, 93%". Same cut-offs as the colors. */
export function describeConfidence(d: Detection): string {
  if (d.edited) return 'corrected';
  const percent = `${Math.round(d.conf * 100)}%`;
  if (d.conf > highConfidence) return `high confidence, ${percent}`;
  if (d.conf >= lowConfidence) return `medium confidence, ${percent}`;
  return `low confidence, ${percent}`;
}

/** Accessible name of a character: "uppercase A, high confidence, 93%". */
export function characterLabel(d: Detection): string {
  return `${spokenLabel(labelOf(d))}, ${describeConfidence(d)}`;
}

/** Index of the character reached by moving `step` places through the reading order, clamped to its ends. */
export function moveInOrder(order: readonly number[], current: number, step: number): number {
  const pos = order.indexOf(current);
  if (pos < 0) return order[0] ?? current;
  return order[Math.min(order.length - 1, Math.max(0, pos + step))]!;
}
