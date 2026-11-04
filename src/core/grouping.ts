import type { Detection, TextLine, Word } from './types';

/** Tolerancia vertical entre vecinas de una línea, en altos medios (calibrado con tool/calibrate_grouping.py). */
export const kLine = 0.6;
/** Corte de palabra: gap horizontal / ancho medio de los dos caracteres. */
export const kWord = 0.1;
/** Gap máximo para encadenar dos caracteres, en altos medios (más lejos son columnas distintas). */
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
 * Agrupa detecciones en líneas y palabras. Trabaja en píxeles de la copia de trabajo, porque `box` está normalizado
 * por ancho y alto por separado. Cada caja se une a su mejor vecina a la derecha (|Δcy| < kLine · alto medio y
 * gap < maxLinkGap · alto medio); los pares se aceptan de menor a mayor puntaje (gap + 2·|Δcy|, en altos) si la
 * izquierda no tiene sucesora y la derecha no tiene predecesora. Mismo algoritmo que la versión Flutter y que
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
  // Orden estable: empate por la cadena que empezó antes.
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
