import { describe, expect, it } from 'vitest';
import {
  decodeYoloOutput,
  letterboxInfo,
  letterboxInto,
  modelInputSize,
  modelNumCandidates,
  nonMaxSuppression,
} from './yolo';

const N = modelNumCandidates;
const C = 70;

/** Salida vacía [74, N] con un candidato escrito en la columna `i`. */
function setCandidate(out: Float32Array, i: number, cx: number, cy: number, w: number, h: number, cls: number, score: number) {
  out[i] = cx;
  out[N + i] = cy;
  out[2 * N + i] = w;
  out[3 * N + i] = h;
  out[(4 + cls) * N + i] = score;
}

describe('letterboxInfo', () => {
  it('imagen vertical 720x1280: escala 1, relleno lateral', () => {
    const lb = letterboxInfo(720, 1280);
    expect(lb).toEqual({ r: 1, padX: 280, padY: 0, scaledW: 720, scaledH: 1280 });
  });

  it('imagen ancha 2560x1280: escala 0.5, relleno vertical', () => {
    const lb = letterboxInfo(2560, 1280);
    expect(lb.r).toBe(0.5);
    expect([lb.scaledW, lb.scaledH, lb.padX, lb.padY]).toEqual([1280, 640, 0, 320]);
  });
});

describe('letterboxInto', () => {
  it('rellena con gris 114/255 y copia píxeles sin escalar', () => {
    const size = 8;
    const w = 4;
    const h = 8;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([255, 0, 0, 255], i * 4);
    const out = new Float32Array(size * size * 3);
    const lb = letterboxInto(rgba, w, h, out, size);
    expect(lb.padX).toBe(2);
    expect(out[0]).toBeCloseTo(114 / 255, 6); // esquina: relleno
    const inside = (0 * size + 2) * 3; // primera fila de imagen
    expect([out[inside], out[inside + 1], out[inside + 2]]).toEqual([1, 0, 0]);
  });

  it('rechaza tamaños de buffer inconsistentes', () => {
    expect(() => letterboxInto(new Uint8Array(3), 1, 1, new Float32Array(3), 1)).toThrow();
  });
});

describe('nonMaxSuppression', () => {
  it('descarta el solapado de menor puntaje y conserva el distante', () => {
    const boxes = new Float64Array([0, 0, 10, 10, 1, 1, 11, 11, 50, 50, 60, 60]);
    expect(nonMaxSuppression(boxes, [0.6, 0.9, 0.7], 0.45)).toEqual([1, 2]);
  });
});

describe('decodeYoloOutput', () => {
  it('decodifica, aplica NMS, quita el relleno y normaliza a la imagen', () => {
    const out = new Float32Array((4 + C) * N);
    // Imagen 720x1280: r = 1, padX = 280. Caja de 100x100 px de imagen centrada en (360, 640).
    const lb = letterboxInfo(720, 1280);
    const cx = (360 + lb.padX) / modelInputSize;
    const cy = 640 / modelInputSize;
    setCandidate(out, 5, cx, cy, 100 / modelInputSize, 100 / modelInputSize, 17, 0.9);
    setCandidate(out, 9, cx + 0.001, cy, 100 / modelInputSize, 100 / modelInputSize, 3, 0.6); // solapada: cae por NMS
    setCandidate(out, 11, cx, cy, 100 / modelInputSize, 100 / modelInputSize, 4, 0.1); // bajo el umbral

    const dets = decodeYoloOutput(out, lb, 720, 1280);
    expect(dets).toHaveLength(1);
    const det = dets[0]!;
    expect(det.cls).toBe(17);
    expect(det.conf).toBeCloseTo(0.9, 6);
    expect(det.box[0]).toBeCloseTo(310 / 720, 5);
    expect(det.box[1]).toBeCloseTo(590 / 1280, 5);
    expect(det.box[2]).toBeCloseTo(410 / 720, 5);
    expect(det.box[3]).toBeCloseTo(690 / 1280, 5);
  });

  it('salida de tamaño equivocado lanza', () => {
    expect(() => decodeYoloOutput(new Float32Array(10), letterboxInfo(10, 10), 10, 10)).toThrow();
  });
});
