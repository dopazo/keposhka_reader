import { cropWindow, fullCrop, isFullCrop, type CropRect } from './crop';
import { letterboxFill } from './yolo';

/** Longest side of the working copy. Same value as the Flutter version (`image_preparation.dart`). */
export const maxWorkingSide = 4096;

/** The normalized image (EXIF, downscale and rotation applied) as RGBA. Base of detection, overlay and export. */
export interface WorkingImage {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Decoded image (EXIF applied), same shape as the working copy. */
export type DecodedImage = WorkingImage;

/** Size of the canvas that contains `width` x `height` rotated `angleDegrees`. */
export function rotatedExtent(width: number, height: number, angleDegrees: number): [number, number] {
  const t = (angleDegrees * Math.PI) / 180;
  const c = Math.abs(Math.cos(t));
  const s = Math.abs(Math.sin(t));
  // The 1e-9 keeps 90 degrees from yielding a canvas 1 px too big through floating point error.
  const extent = (v: number) => Math.ceil(v - 1e-9);
  return [extent(width * c + height * s), extent(width * s + height * c)];
}

/** Normalizes an angle to [-180, 180]. */
export function normalizeAngle(degrees: number): number {
  let a = ((degrees % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return a;
}

/** Bilinear resize, OpenCV `INTER_LINEAR` convention (pixel centres at +0.5, no antialiasing). */
export function resizeBilinearRgba(src: DecodedImage, dstW: number, dstH: number): WorkingImage {
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const { width: sw, height: sh, rgba: s } = src;
  const scaleX = sw / dstW;
  const scaleY = sh / dstH;
  const x0s = new Int32Array(dstW);
  const wxs = new Float64Array(dstW);
  for (let x = 0; x < dstW; x++) {
    let fx = (x + 0.5) * scaleX - 0.5;
    let sx = Math.floor(fx);
    fx -= sx;
    if (sx < 0) {
      sx = 0;
      fx = 0;
    }
    if (sx >= sw - 1) {
      sx = sw - 1;
      fx = 0;
    }
    x0s[x] = sx;
    wxs[x] = fx;
  }
  let o = 0;
  for (let y = 0; y < dstH; y++) {
    let fy = (y + 0.5) * scaleY - 0.5;
    let sy = Math.floor(fy);
    fy -= sy;
    if (sy < 0) {
      sy = 0;
      fy = 0;
    }
    if (sy >= sh - 1) {
      sy = sh - 1;
      fy = 0;
    }
    const row0 = sy * sw * 4;
    const row1 = (sy + 1 < sh ? sy + 1 : sy) * sw * 4;
    for (let x = 0; x < dstW; x++) {
      const sx = x0s[x]!;
      const fx = wxs[x]!;
      const i00 = row0 + sx * 4;
      const i01 = sx + 1 < sw ? i00 + 4 : i00;
      const i10 = row1 + sx * 4;
      const i11 = sx + 1 < sw ? i10 + 4 : i10;
      for (let c = 0; c < 4; c++) {
        const top = s[i00 + c]! + (s[i01 + c]! - s[i00 + c]!) * fx;
        const bottom = s[i10 + c]! + (s[i11 + c]! - s[i10 + c]!) * fx;
        out[o + c] = Math.floor(top + (bottom - top) * fy + 0.5);
      }
      o += 4;
    }
  }
  return { rgba: out, width: dstW, height: dstH };
}

/** Downscales (bilinear) when the longest side exceeds `maxSide`; otherwise returns the image as is. */
export function downscaleToMax(src: DecodedImage, maxSide: number): DecodedImage {
  const longSide = Math.max(src.width, src.height);
  if (longSide <= maxSide) return src;
  const r = maxSide / longSide;
  return resizeBilinearRgba(src, Math.max(1, Math.floor(src.width * r + 0.5)), Math.max(1, Math.floor(src.height * r + 0.5)));
}

/**
 * Rotates `src` by `angleDegrees` (positive = clockwise on screen). The canvas grows to contain the rotated image and
 * what falls outside is filled with gray `letterboxFill`, which the model already sees as neutral background.
 */
export function rotateRgba(
  src: DecodedImage,
  angleDegrees: number,
  window?: { x: number; y: number; w: number; h: number },
): WorkingImage {
  const t = (angleDegrees * Math.PI) / 180;
  const cosT = Math.cos(t);
  const sinT = Math.sin(t);
  const { width: sw, height: sh, rgba: s } = src;
  const [dw, dh] = rotatedExtent(sw, sh, angleDegrees);
  // Only the pixels of the window (a crop of the rotated canvas) are computed; without one, the whole canvas.
  const win = window ?? { x: 0, y: 0, w: dw, h: dh };
  const out = new Uint8ClampedArray(win.w * win.h * 4);

  const cxS = sw / 2;
  const cyS = sh / 2;
  const cxD = dw / 2;
  const cyD = dh / 2;
  let o = 0;
  for (let y = win.y; y < win.y + win.h; y++) {
    const dy = y + 0.5 - cyD;
    for (let x = win.x; x < win.x + win.w; x++) {
      const dx = x + 0.5 - cxD;
      // Inverse rotation (y axis down): source = R(-t) * destination.
      const fx = dx * cosT + dy * sinT + cxS - 0.5;
      const fy = -dx * sinT + dy * cosT + cyS - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      if (x0 < -1 || y0 < -1 || x0 >= sw || y0 >= sh) {
        out[o] = letterboxFill;
        out[o + 1] = letterboxFill;
        out[o + 2] = letterboxFill;
        out[o + 3] = 255;
        o += 4;
        continue;
      }
      const ax = fx - x0;
      const ay = fy - y0;
      // Index of each neighbour, or -1 if it falls outside (the fill gray is used).
      const inX0 = x0 >= 0;
      const inX1 = x0 + 1 < sw;
      const inY0 = y0 >= 0;
      const inY1 = y0 + 1 < sh;
      const i00 = inX0 && inY0 ? (y0 * sw + x0) * 4 : -1;
      const i01 = inX1 && inY0 ? (y0 * sw + x0 + 1) * 4 : -1;
      const i10 = inX0 && inY1 ? ((y0 + 1) * sw + x0) * 4 : -1;
      const i11 = inX1 && inY1 ? ((y0 + 1) * sw + x0 + 1) * 4 : -1;
      for (let c = 0; c < 4; c++) {
        const fill = c === 3 ? 255 : letterboxFill;
        const p00 = i00 < 0 ? fill : s[i00 + c]!;
        const p01 = i01 < 0 ? fill : s[i01 + c]!;
        const p10 = i10 < 0 ? fill : s[i10 + c]!;
        const p11 = i11 < 0 ? fill : s[i11 + c]!;
        const top = p00 + (p01 - p00) * ax;
        const bottom = p10 + (p11 - p10) * ax;
        out[o + c] = Math.floor(top + (bottom - top) * ay + 0.5);
      }
      o += 4;
    }
  }
  return { rgba: out, width: win.w, height: win.h };
}

/** Copies a rectangle out of an image. */
export function cropRgba(src: DecodedImage, win: { x: number; y: number; w: number; h: number }): WorkingImage {
  const out = new Uint8ClampedArray(win.w * win.h * 4);
  for (let y = 0; y < win.h; y++) {
    const from = ((win.y + y) * src.width + win.x) * 4;
    out.set(src.rgba.subarray(from, from + win.w * 4), y * win.w * 4);
  }
  return { rgba: out, width: win.w, height: win.h };
}

/**
 * Builds the working copy from the decoded image (EXIF already applied): downscale first so that the final, rotated
 * result has its longest side <= `maxWorkingSide` (rotating first at 45 degrees would create a canvas up to 41% bigger
 * only to shrink it again), then rotate, then shrink again if rounding left it 1 px over.
 */
export function prepareWorkingImage(decoded: DecodedImage, angleDegrees = 0, crop: CropRect | null = null): DecodedImage {
  const noRotation = angleDegrees % 360 === 0;
  const full = isFullCrop(crop);
  if (noRotation && full) return downscaleToMax(decoded, maxWorkingSide);
  const c = full ? fullCrop : crop!;
  // The crop is a fraction of the rotated canvas. It is cut at full resolution, so the 4096 cap applies to the crop
  // (a small piece of a big photo keeps its detail); the scale is chosen so that the crop itself fits.
  const [rw, rh] = noRotation ? [decoded.width, decoded.height] : rotatedExtent(decoded.width, decoded.height, angleDegrees);
  const r = maxWorkingSide / Math.max(c.w * rw, c.h * rh);
  const work =
    r >= 1
      ? decoded
      : resizeBilinearRgba(decoded, Math.max(1, Math.floor(decoded.width * r)), Math.max(1, Math.floor(decoded.height * r)));
  if (noRotation) return downscaleToMax(cropRgba(work, cropWindow(c, work.width, work.height)), maxWorkingSide);
  const [dw, dh] = rotatedExtent(work.width, work.height, angleDegrees);
  const window = full ? undefined : cropWindow(c, dw, dh);
  return downscaleToMax(rotateRgba(work, angleDegrees, window), maxWorkingSide);
}
