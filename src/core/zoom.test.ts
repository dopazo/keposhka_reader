import { describe, expect, it } from 'vitest';
import { clampView, maxZoom, zoomAt, type Geometry } from './zoom';

// Viewer 400x300, stage 400x200 centred vertically (oy = 50).
const g: Geometry = { stageW: 400, stageH: 200, viewW: 400, viewH: 300, ox: 0, oy: 50 };
const identity = { scale: 1, tx: 0, ty: 0 };

describe('clampView', () => {
  it('limits the scale to 1..4', () => {
    expect(clampView({ scale: 9, tx: 0, ty: 0 }, g).scale).toBe(maxZoom);
    expect(clampView({ scale: 0.2, tx: 0, ty: 0 }, g).scale).toBe(1);
  });

  it('keeps the stage centred when smaller than the viewer and covering when larger', () => {
    expect(clampView({ scale: 1, tx: 50, ty: 70 }, g)).toEqual({ scale: 1, tx: 0, ty: 0 });
    const v = clampView({ scale: 2, tx: 500, ty: 500 }, g);
    expect(v.tx).toBe(0); // the left edge cannot leave 0
    expect(v.ty).toBe(-50); // stage top at viewer 0 -> ty = 0 - oy
    const w = clampView({ scale: 2, tx: -5000, ty: -5000 }, g);
    expect(w.tx).toBe(-400); // right edge at the viewer's right: left = 400 - 800
    expect(w.ty).toBe(-150); // bottom edge: left = 300 - 400 = -100 -> ty = -100 - 50
  });
});

describe('zoomAt', () => {
  it('keeps the point under the cursor fixed', () => {
    const v = zoomAt(identity, 2, 300, 150, g);
    const after = { x: (300 - g.ox - v.tx) / v.scale, y: (150 - g.oy - v.ty) / v.scale };
    expect(after.x).toBeCloseTo(300);
    expect(after.y).toBeCloseTo(100);
  });

  it('zooming back out to 1 recentres', () => {
    const z = zoomAt(identity, 3, 100, 100, g);
    expect(zoomAt(z, 1 / 3, 100, 100, g)).toEqual(identity);
  });
});
