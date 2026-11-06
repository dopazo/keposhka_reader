/**
 * Crop rectangle, normalized (0..1) over the rotated canvas: what the user sees in the Prepare screen, with the corners
 * the rotation leaves empty included. Applied at full resolution before the 4096 px cap, so zooming into a small piece
 * of a big photo keeps its detail.
 */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const fullCrop: CropRect = { x: 0, y: 0, w: 1, h: 1 };

/** Smallest side of the crop (fraction of the canvas): below this the handles would be impossible to grab. */
export const minCrop = 0.04;

const eps = 1e-6;

export const isFullCrop = (c: CropRect | null | undefined): boolean =>
  !c || (c.x <= eps && c.y <= eps && c.w >= 1 - eps && c.h >= 1 - eps);

export type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Crop after dragging `handle` by (`dx`, `dy`), in fractions of the canvas, from the crop as it was when the drag
 * started. The result always stays inside the canvas and at least `minCrop` wide and tall.
 */
export function dragCrop(start: CropRect, handle: CropHandle, dx: number, dy: number): CropRect {
  if (handle === 'move') {
    return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) };
  }
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (handle.includes('w')) left = clamp(left + dx, 0, right - minCrop);
  if (handle.includes('e')) right = clamp(right + dx, left + minCrop, 1);
  if (handle.includes('n')) top = clamp(top + dy, 0, bottom - minCrop);
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + minCrop, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Crop in whole pixels of a `width` x `height` canvas: inside it and at least 1 px. */
export function cropWindow(c: CropRect, width: number, height: number): { x: number; y: number; w: number; h: number } {
  const x = clamp(Math.round(c.x * width), 0, width - 1);
  const y = clamp(Math.round(c.y * height), 0, height - 1);
  return {
    x,
    y,
    w: clamp(Math.round(c.w * width), 1, width - x),
    h: clamp(Math.round(c.h * height), 1, height - y),
  };
}
