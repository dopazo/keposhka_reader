import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { groupDetections, kLine, kWord, maxLinkGap } from './grouping';
import { transcribe } from './transcription';
import type { Detection } from './types';

const golden = JSON.parse(readFileSync('test/golden/detections.json', 'utf8')) as {
  images: { image: string; width: number; height: number; detections: Detection[] }[];
};
const expected = JSON.parse(readFileSync('test/golden/grouping.json', 'utf8')) as {
  k_line: number;
  k_word: number;
  max_link_gap: number;
  images: Record<string, number[][][]>;
};

/** Caja de 40x60 px con la esquina izquierda en (x, y) sobre una imagen de 1000x1000, clase 10 ('A') por defecto. */
const box = (x: number, y: number, cls = 10, w = 40, h = 60, conf = 0.9): Detection => ({
  box: [x / 1000, y / 1000, (x + w) / 1000, (y + h) / 1000],
  cls,
  conf,
});
const group = (d: Detection[]) => groupDetections(d, 1000, 1000);

describe('groupDetections', () => {
  it('sin detecciones', () => {
    expect(group([])).toEqual([]);
  });

  it('palabras por gap relativo al ancho medio', () => {
    // Gaps: 2 px (0.05 anchos, misma palabra), 8 px (0.2 anchos, palabra nueva).
    expect(group([box(100, 100), box(142, 100), box(190, 100)])).toEqual([[[0, 1], [2]]]);
  });

  it('líneas de arriba abajo y caracteres de izquierda a derecha aunque lleguen desordenados', () => {
    const d = [box(142, 300), box(100, 100), box(100, 300), box(142, 100)];
    expect(group(d)).toEqual([[[1, 3]], [[2, 0]]]);
  });

  it('sigue una línea inclinada (10°) que el agrupamiento por Y global partiría', () => {
    const line1 = Array.from({ length: 12 }, (_, k) => box(100 + 44 * k, 100 + 7.8 * k));
    const line2 = Array.from({ length: 12 }, (_, k) => box(100 + 44 * k, 260 + 7.8 * k));
    const lines = group([...line1, ...line2]);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.flat()).toEqual(Array.from({ length: 12 }, (_, k) => k));
    expect(lines[1]!.flat()).toEqual(Array.from({ length: 12 }, (_, k) => 12 + k));
  });

  it('los dígrafos ocupan su caja como cualquier carácter', () => {
    const d = [box(100, 100, 16), box(142, 100, 11)]; // CH a
    expect(transcribe(d, group(d))).toBe('CHa');
  });

  it('columnas lejanas no se encadenan', () => {
    expect(group([box(100, 100), box(100 + 40 + 60 * 3.5, 100)])).toHaveLength(2);
  });
});

describe('paridad con tool/calibrate_grouping.py sobre las detecciones del test dorado', () => {
  it('mismas constantes', () => {
    expect(expected.k_line).toBe(kLine);
    expect(expected.k_word).toBe(kWord);
    expect(expected.max_link_gap).toBe(maxLinkGap);
  });

  for (const entry of golden.images) {
    it(entry.image, () => {
      expect(groupDetections(entry.detections, entry.width, entry.height)).toEqual(expected.images[entry.image]);
    });
  }

  it('rule_53: transcripción completa', () => {
    const entry = golden.images.find((e) => e.image === 'rule_53.png')!;
    const text = transcribe(entry.detections, groupDetections(entry.detections, entry.width, entry.height)).replaceAll('?', '');
    expect(text.split('\n')).toEqual([
      'MOAT PPAR 53',
      'Additional rounds',
      'of Ministry',
      'Approved therapy',
      'will be made',
      'available to odd',
      'numbers on Tuesdays',
      'and even numbers on',
      'THursdays',
    ]);
  });
});
