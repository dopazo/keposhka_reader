import { describe, expect, it } from 'vitest';
import { cropWindow, dragCrop, fullCrop, isFullCrop, minCrop } from './crop';

const c = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };

describe('isFullCrop', () => {
  it('treats null and the whole canvas as no crop', () => {
    expect(isFullCrop(null)).toBe(true);
    expect(isFullCrop(fullCrop)).toBe(true);
    expect(isFullCrop(c)).toBe(false);
  });
});

describe('dragCrop', () => {
  it('moves without leaving the canvas', () => {
    expect(dragCrop(c, 'move', 0.1, -0.1)).toEqual({ x: 0.30000000000000004, y: 0.19999999999999998, w: 0.4, h: 0.3 });
    expect(dragCrop(c, 'move', 5, 5)).toEqual({ x: 0.6, y: 0.7, w: 0.4, h: 0.3 });
    expect(dragCrop(c, 'move', -5, -5)).toEqual({ ...c, x: 0, y: 0 });
  });

  it('resizes from an edge, keeping the opposite one fixed', () => {
    const r = dragCrop(c, 'w', 0.1, 0);
    expect(r.x).toBeCloseTo(0.3);
    expect(r.x + r.w).toBeCloseTo(0.6);
    const b = dragCrop(c, 's', 0, 0.2);
    expect(b.y).toBeCloseTo(0.3);
    expect(b.y + b.h).toBeCloseTo(0.8);
  });

  it('resizes from a corner on both axes', () => {
    const r = dragCrop(c, 'se', 0.1, 0.1);
    expect(r).toEqual({ x: 0.2, y: 0.3, w: expect.closeTo(0.5), h: expect.closeTo(0.4) });
    const n = dragCrop(c, 'nw', -0.1, -0.1);
    expect(n.x).toBeCloseTo(0.1);
    expect(n.y).toBeCloseTo(0.2);
    expect(n.x + n.w).toBeCloseTo(0.6);
  });

  it('never collapses below the minimum or crosses the opposite edge', () => {
    const r = dragCrop(c, 'e', -5, 0);
    expect(r.w).toBeCloseTo(minCrop);
    expect(r.x).toBe(0.2);
    const l = dragCrop(c, 'w', 5, 0);
    expect(l.w).toBeCloseTo(minCrop);
    expect(l.x + l.w).toBeCloseTo(0.6);
  });

  it('never leaves the canvas', () => {
    const r = dragCrop(c, 'se', 5, 5);
    expect(r.x + r.w).toBeCloseTo(1);
    expect(r.y + r.h).toBeCloseTo(1);
    const l = dragCrop(c, 'nw', -5, -5);
    expect(l.x).toBe(0);
    expect(l.y).toBe(0);
  });
});

describe('cropWindow', () => {
  it('converts to whole pixels inside the canvas', () => {
    expect(cropWindow(c, 100, 200)).toEqual({ x: 20, y: 60, w: 40, h: 60 });
    expect(cropWindow(fullCrop, 100, 200)).toEqual({ x: 0, y: 0, w: 100, h: 200 });
  });

  it('keeps at least 1 px and stays inside', () => {
    expect(cropWindow({ x: 0.999, y: 0.999, w: 0.5, h: 0.5 }, 10, 10)).toEqual({ x: 9, y: 9, w: 1, h: 1 });
    expect(cropWindow({ x: 0, y: 0, w: 0, h: 0 }, 10, 10)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});
