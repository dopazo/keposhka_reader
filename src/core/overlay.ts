import type { Detection, TextLine, Word } from './types';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Box of a detection in pixels of the working image (`box` is normalized per axis). */
export function absoluteBox(d: Detection, width: number, height: number): Rect {
  return { left: d.box[0] * width, top: d.box[1] * height, right: d.box[2] * width, bottom: d.box[3] * height };
}

export const inflate = (r: Rect, by: number): Rect => ({
  left: r.left - by,
  top: r.top - by,
  right: r.right + by,
  bottom: r.bottom + by,
});

/** Panel behind a word: union of its character boxes plus a margin of 10% of their mean height. */
export function wordPanel(word: Word, detections: readonly Detection[], width: number, height: number): Rect {
  let r: Rect | null = null;
  let hSum = 0;
  for (const i of word) {
    const b = absoluteBox(detections[i]!, width, height);
    r = r
      ? {
          left: Math.min(r.left, b.left),
          top: Math.min(r.top, b.top),
          right: Math.max(r.right, b.right),
          bottom: Math.max(r.bottom, b.bottom),
        }
      : b;
    hSum += b.bottom - b.top;
  }
  return inflate(r!, (0.1 * hSum) / word.length);
}

/**
 * Character under a point (pixels of the image): among the boxes containing it (grown by 15% of their short side,
 * which helps with small boxes) the one with the nearest centre. `null` if none.
 */
export function hitTestDetection(
  detections: readonly Detection[],
  width: number,
  height: number,
  x: number,
  y: number,
): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  detections.forEach((d, i) => {
    const b = absoluteBox(d, width, height);
    const g = inflate(b, 0.15 * Math.min(b.right - b.left, b.bottom - b.top));
    if (x < g.left || x > g.right || y < g.top || y > g.bottom) return;
    const dist = ((b.left + b.right) / 2 - x) ** 2 + ((b.top + b.bottom) / 2 - y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

/** Indices in reading order (lines top to bottom, words left to right); any left out of the lines go last. */
export function readingOrder(lines: readonly TextLine[], count: number): number[] {
  const order = lines.flat(2);
  const seen = new Set(order);
  for (let i = 0; i < count; i++) if (!seen.has(i)) order.push(i);
  return order;
}
