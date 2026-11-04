import { describe, expect, it } from 'vitest';
import { letterboxFill } from './yolo';
import {
  downscaleToMax,
  maxWorkingSide,
  normalizeAngle,
  prepareWorkingImage,
  rotatedExtent,
  rotateRgba,
  type DecodedImage,
} from './preparation';

/** Image of `w` x `h` where pixel i has R = i (and G = B = 0, A = 255). */
function indexed(w: number, h: number): DecodedImage {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set([i, 0, 0, 255], i * 4);
  return { rgba, width: w, height: h };
}

const red = (img: DecodedImage) => Array.from({ length: img.width * img.height }, (_, i) => img.rgba[i * 4]);

describe('rotatedExtent', () => {
  it('swaps the sides at 90 degrees without a floating point extra pixel', () => {
    expect(rotatedExtent(100, 50, 90)).toEqual([50, 100]);
    expect(rotatedExtent(100, 50, -90)).toEqual([50, 100]);
    expect(rotatedExtent(100, 50, 180)).toEqual([100, 50]);
    expect(rotatedExtent(100, 50, 0)).toEqual([100, 50]);
  });

  it('grows the canvas at 45 degrees', () => {
    expect(rotatedExtent(100, 100, 45)).toEqual([142, 142]);
  });
});

describe('normalizeAngle', () => {
  it('wraps into [-180, 180]', () => {
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-270)).toBe(90);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(180)).toBe(180);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(450)).toBe(90);
  });
});

describe('rotateRgba', () => {
  it('rotates 90 degrees clockwise', () => {
    // 2x2: [0 1 / 2 3] -> clockwise: [2 0 / 3 1]
    expect(red(rotateRgba(indexed(2, 2), 90))).toEqual([2, 0, 3, 1]);
  });

  it('rotates a non-square image 90 degrees clockwise', () => {
    // 3x1: [0 1 2] -> 1x3 column read top to bottom
    const r = rotateRgba(indexed(3, 1), 90);
    expect([r.width, r.height]).toEqual([1, 3]);
    expect(red(r)).toEqual([0, 1, 2]);
  });

  it('rotates 180 and -90 consistently', () => {
    expect(red(rotateRgba(indexed(2, 2), 180))).toEqual([3, 2, 1, 0]);
    expect(red(rotateRgba(indexed(2, 2), -90))).toEqual([1, 3, 0, 2]);
  });

  it('fills the corners with the letterbox gray', () => {
    const r = rotateRgba(indexed(10, 10), 45);
    expect([r.width, r.height]).toEqual([15, 15]);
    expect(Array.from(r.rgba.slice(0, 4))).toEqual([letterboxFill, letterboxFill, letterboxFill, 255]);
  });
});

describe('downscaleToMax / prepareWorkingImage', () => {
  it('leaves small images untouched (same object)', () => {
    const img = indexed(8, 4);
    expect(downscaleToMax(img, 8)).toBe(img);
    expect(prepareWorkingImage(img, 0)).toBe(img);
    expect(prepareWorkingImage(img, 360)).toBe(img);
  });

  it('downscales so the longest side fits', () => {
    const r = downscaleToMax(indexed(10, 5), 4);
    expect([r.width, r.height]).toEqual([4, 2]);
  });

  it('keeps the rotated canvas within the limit', () => {
    const big = { rgba: new Uint8ClampedArray(4096 * 4096 * 4), width: 4096, height: 4096 };
    const r = prepareWorkingImage(big, 45);
    expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(maxWorkingSide);
    expect(Math.max(r.width, r.height)).toBeGreaterThan(4090);
  });
});
