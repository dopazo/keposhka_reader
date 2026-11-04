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

/** 40x60 px box with its top-left corner at (x, y) on a 1000x1000 image, class 10 ('A') by default. */
const box = (x: number, y: number, cls = 10, w = 40, h = 60, conf = 0.9): Detection => ({
  box: [x / 1000, y / 1000, (x + w) / 1000, (y + h) / 1000],
  cls,
  conf,
});
const group = (d: Detection[]) => groupDetections(d, 1000, 1000);

describe('groupDetections', () => {
  it('no detections', () => {
    expect(group([])).toEqual([]);
  });

  it('words split by gap relative to the mean width', () => {
    // Gaps: 2 px (0.05 widths, same word), 8 px (0.2 widths, new word).
    expect(group([box(100, 100), box(142, 100), box(190, 100)])).toEqual([[[0, 1], [2]]]);
  });

  it('lines top to bottom and characters left to right even when they arrive unordered', () => {
    const d = [box(142, 300), box(100, 100), box(100, 300), box(142, 100)];
    expect(group(d)).toEqual([[[1, 3]], [[2, 0]]]);
  });

  it('follows a tilted line (10°) that a global Y grouping would split', () => {
    const line1 = Array.from({ length: 12 }, (_, k) => box(100 + 44 * k, 100 + 7.8 * k));
    const line2 = Array.from({ length: 12 }, (_, k) => box(100 + 44 * k, 260 + 7.8 * k));
    const lines = group([...line1, ...line2]);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.flat()).toEqual(Array.from({ length: 12 }, (_, k) => k));
    expect(lines[1]!.flat()).toEqual(Array.from({ length: 12 }, (_, k) => 12 + k));
  });

  it('digraphs take their box like any other character', () => {
    const d = [box(100, 100, 16), box(142, 100, 11)]; // CH a
    expect(transcribe(d, group(d))).toBe('CHa');
  });

  it('distant columns are not chained', () => {
    expect(group([box(100, 100), box(100 + 40 + 60 * 3.5, 100)])).toHaveLength(2);
  });
});

describe('parity with tool/calibrate_grouping.py on the golden detections', () => {
  it('same constants', () => {
    expect(expected.k_line).toBe(kLine);
    expect(expected.k_word).toBe(kWord);
    expect(expected.max_link_gap).toBe(maxLinkGap);
  });

  for (const entry of golden.images) {
    it(entry.image, () => {
      expect(groupDetections(entry.detections, entry.width, entry.height)).toEqual(expected.images[entry.image]);
    });
  }

  it('rule_53: full transcription', () => {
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
