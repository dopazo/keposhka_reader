import { describe, expect, it } from 'vitest';
import { hitTestDetection, readingOrder, wordPanel } from './overlay';
import type { Detection } from './types';

const det = (l: number, t: number, r: number, b: number): Detection => ({ box: [l, t, r, b], cls: 0, conf: 1 });

describe('wordPanel', () => {
  it('unites the boxes and adds 10% of the mean height (in pixels, per axis)', () => {
    // 200x100 image: boxes of 20x10 px at (20,10) and (50,10) -> union (20,10)-(70,20), mean height 10, margin 1
    const dets = [det(0.1, 0.1, 0.2, 0.2), det(0.25, 0.1, 0.35, 0.2)];
    expect(wordPanel([0, 1], dets, 200, 100)).toEqual({ left: 19, top: 9, right: 71, bottom: 21 });
  });
});

describe('hitTestDetection', () => {
  const dets = [det(0.1, 0.1, 0.2, 0.2), det(0.21, 0.1, 0.31, 0.2)];

  it('returns the containing box', () => {
    expect(hitTestDetection(dets, 100, 100, 15, 15)).toBe(0);
  });

  it('prefers the nearest centre when grown boxes overlap', () => {
    expect(hitTestDetection(dets, 100, 100, 20.2, 15)).toBe(0);
    expect(hitTestDetection(dets, 100, 100, 20.9, 15)).toBe(1);
  });

  it('tolerates a tap slightly outside a small box and returns null far away', () => {
    expect(hitTestDetection(dets, 100, 100, 9.5, 15)).toBe(0); // 15% of the 10 px short side = 1.5 px
    expect(hitTestDetection(dets, 100, 100, 60, 60)).toBeNull();
  });
});

describe('readingOrder', () => {
  it('follows the lines and appends the unassigned', () => {
    expect(readingOrder([[[2, 0], [1]]], 5)).toEqual([2, 0, 1, 3, 4]);
  });
});
