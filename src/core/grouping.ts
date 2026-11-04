import type { Detection, TextLine, Word } from './types';

/** Vertical tolerance between neighbours in a line, in mean heights (calibrated with tool/calibrate_grouping.py). */
export const kLine = 0.6;
/** Word break: horizontal gap / mean width of the two characters. */
export const kWord = 0.1;
/** Maximum gap to chain two characters, in mean heights (farther apart means different columns). */
export const maxLinkGap = 3.0;

interface PxBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}
interface Pair {
  score: number;
  i: number;
  j: number;
}

/**
 * Groups detections into lines and words. Works in pixels of the working image, because `box` is normalized by
 * width and height separately. Each box is linked to its best neighbour on the right (|Δcy| < kLine · mean height and
 * gap < maxLinkGap · mean height); pairs are accepted from lowest to highest score (gap + 2·|Δcy|, in heights) if the
 * left box has no successor and the right one has no predecessor. Same algorithm as the Flutter version and
 * `tool/calibrate_grouping.py`.
 */
export function groupDetections(detections: readonly Detection[], width: number, height: number): TextLine[] {
  const n = detections.length;
  const boxes: PxBox[] = detections.map((d) => {
    const l = d.box[0] * width;
    const t = d.box[1] * height;
    const r = d.box[2] * width;
    const b = d.box[3] * height;
    return { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
  });

  const pairs: Pair[] = [];
  for (let i = 0; i < n; i++) {
    const a = boxes[i]!;
    for (let j = 0; j < n; j++) {
      const b = boxes[j]!;
      if (b.cx <= a.cx) continue;
      const mh = (a.h + b.h) / 2;
      const dy = Math.abs(b.cy - a.cy);
      const gap = b.cx - b.w / 2 - (a.cx + a.w / 2);
      if (dy < kLine * mh && gap < maxLinkGap * mh) {
        pairs.push({ score: Math.max(gap, 0) / mh + (2 * dy) / mh, i, j });
      }
    }
  }
  pairs.sort((p, q) => (p.score !== q.score ? p.score - q.score : p.i !== q.i ? p.i - q.i : p.j - q.j));

  const succ: (number | null)[] = new Array(n).fill(null);
  const pred: (number | null)[] = new Array(n).fill(null);
  for (const p of pairs) {
    if (succ[p.i] === null && pred[p.j] === null) {
      succ[p.i] = p.j;
      pred[p.j] = p.i;
    }
  }

  const chains: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (pred[i] !== null) continue;
    const chain: number[] = [];
    for (let k: number | null = i; k !== null; k = succ[k]!) chain.push(k);
    chains.push(chain);
  }
  const meanCy = (c: number[]) => c.reduce((s, k) => s + boxes[k]!.cy, 0) / c.length;
  const keyed = chains.map((chain, idx) => ({ cy: meanCy(chain), chain, idx }));
  // Stable order: ties go to the chain that started first.
  keyed.sort((x, y) => (x.cy !== y.cy ? x.cy - y.cy : x.idx - y.idx));
  return keyed.map((k) => splitWords(k.chain, boxes));
}

function splitWords(chain: number[], boxes: PxBox[]): Word[] {
  const words: Word[] = [];
  let current: number[] = [chain[0]!];
  for (let k = 1; k < chain.length; k++) {
    const a = boxes[chain[k - 1]!]!;
    const b = boxes[chain[k]!]!;
    const gap = b.cx - b.w / 2 - (a.cx + a.w / 2);
    if (gap / ((a.w + b.w) / 2) > kWord) {
      words.push(current);
      current = [];
    }
    current.push(chain[k]!);
  }
  words.push(current);
  return words;
}
