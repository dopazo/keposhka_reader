import type { Detection } from './types';

/** Model contract (see README). */
export const modelInputSize = 1280;
export const modelNumClasses = 70;
export const modelNumCandidates = 33600;
export const defaultConfidenceThreshold = 0.25;
export const defaultIouThreshold = 0.45;
/** Letterbox padding gray (same as Ultralytics). */
export const letterboxFill = 114;

/** How the image was placed inside the 1280 canvas. */
export interface LetterboxInfo {
  /** Image -> canvas scale. */
  r: number;
  /** Left and top padding, in canvas pixels. */
  padX: number;
  padY: number;
  /** Size of the scaled image inside the canvas. */
  scaledW: number;
  scaledH: number;
}

export function letterboxInfo(width: number, height: number, size = modelInputSize): LetterboxInfo {
  const r = Math.min(size / width, size / height);
  const clamp = (v: number) => Math.min(size, Math.max(1, v));
  const scaledW = clamp(Math.floor(width * r + 0.5));
  const scaledH = clamp(Math.floor(height * r + 0.5));
  return { r, padX: Math.trunc((size - scaledW) / 2), padY: Math.trunc((size - scaledH) / 2), scaledW, scaledH };
}

/**
 * Writes the letterboxed RGBA image into `out` (flat NHWC, size*size*3, RGB /255). Resizing is bilinear with the
 * OpenCV `INTER_LINEAR` convention (pixel centres at +0.5, no antialiasing), the one Ultralytics uses.
 */
export function letterboxInto(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  out: Float32Array,
  size = modelInputSize,
): LetterboxInfo {
  if (rgba.length !== width * height * 4) throw new Error('rgba does not match width*height*4');
  if (out.length !== size * size * 3) throw new Error('out does not match size*size*3');
  const lb = letterboxInfo(width, height, size);
  out.fill(letterboxFill / 255);

  const scaleX = width / lb.scaledW;
  const scaleY = height / lb.scaledH;

  const x0s = new Int32Array(lb.scaledW);
  const wxs = new Float64Array(lb.scaledW);
  for (let x = 0; x < lb.scaledW; x++) {
    let fx = (x + 0.5) * scaleX - 0.5;
    let sx = Math.floor(fx);
    fx -= sx;
    if (sx < 0) {
      sx = 0;
      fx = 0;
    }
    if (sx >= width - 1) {
      sx = width - 1;
      fx = 0;
    }
    x0s[x] = sx;
    wxs[x] = fx;
  }

  const inv255 = 1 / 255;
  for (let y = 0; y < lb.scaledH; y++) {
    let fy = (y + 0.5) * scaleY - 0.5;
    let sy = Math.floor(fy);
    fy -= sy;
    if (sy < 0) {
      sy = 0;
      fy = 0;
    }
    if (sy >= height - 1) {
      sy = height - 1;
      fy = 0;
    }
    const row0 = sy * width * 4;
    const row1 = (sy + 1 < height ? sy + 1 : sy) * width * 4;
    let o = ((y + lb.padY) * size + lb.padX) * 3;
    for (let x = 0; x < lb.scaledW; x++) {
      const sx = x0s[x]!;
      const fx = wxs[x]!;
      const i00 = row0 + sx * 4;
      const i01 = sx + 1 < width ? i00 + 4 : i00;
      const i10 = row1 + sx * 4;
      const i11 = sx + 1 < width ? i10 + 4 : i10;
      for (let c = 0; c < 3; c++) {
        const top = rgba[i00 + c]! + (rgba[i01 + c]! - rgba[i00 + c]!) * fx;
        const bottom = rgba[i10 + c]! + (rgba[i11 + c]! - rgba[i10 + c]!) * fx;
        out[o + c] = (top + (bottom - top) * fy) * inv255;
      }
      o += 3;
    }
  }
  return lb;
}

export interface DecodeOptions {
  confidenceThreshold?: number;
  iouThreshold?: number;
  numCandidates?: number;
  numClasses?: number;
  size?: number;
}

/**
 * Decodes the `[1, 74, 33600]` output (channels first, flat) and applies NMS across all classes. Returns boxes
 * normalized to [0, 1] over the `imageWidth` x `imageHeight` image, in descending score order.
 */
export function decodeYoloOutput(
  output: Float32Array,
  lb: LetterboxInfo,
  imageWidth: number,
  imageHeight: number,
  opts: DecodeOptions = {},
): Detection[] {
  const confThr = opts.confidenceThreshold ?? defaultConfidenceThreshold;
  const iouThr = opts.iouThreshold ?? defaultIouThreshold;
  const n = opts.numCandidates ?? modelNumCandidates;
  const numClasses = opts.numClasses ?? modelNumClasses;
  const size = opts.size ?? modelInputSize;
  if (output.length !== (4 + numClasses) * n) throw new Error('unexpected output size');

  // 1. Argmax per candidate and confidence filter.
  const keptIdx: number[] = [];
  const keptCls: number[] = [];
  const keptScore: number[] = [];
  for (let i = 0; i < n; i++) {
    let best = output[4 * n + i]!;
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) {
      const s = output[(4 + c) * n + i]!;
      if (s > best) {
        best = s;
        bestC = c;
      }
    }
    if (best >= confThr) {
      keptIdx.push(i);
      keptCls.push(bestC);
      keptScore.push(best);
    }
  }
  if (keptIdx.length === 0) return [];

  // 2. cx, cy, w, h (0-1 over the canvas) -> corners in canvas pixels.
  const m = keptIdx.length;
  const boxes = new Float64Array(m * 4);
  for (let k = 0; k < m; k++) {
    const i = keptIdx[k]!;
    const cx = output[i]! * size;
    const cy = output[n + i]! * size;
    const w = output[2 * n + i]! * size;
    const h = output[3 * n + i]! * size;
    boxes[k * 4] = cx - w / 2;
    boxes[k * 4 + 1] = cy - h / 2;
    boxes[k * 4 + 2] = cx + w / 2;
    boxes[k * 4 + 3] = cy + h / 2;
  }

  // 3. NMS (IoU on the canvas, across all classes).
  const keep = nonMaxSuppression(boxes, keptScore, iouThr);

  // 4. Remove padding, go back to image pixels and normalize.
  const toX = (v: number) => Math.min(Math.max((v - lb.padX) / lb.r, 0), imageWidth) / imageWidth;
  const toY = (v: number) => Math.min(Math.max((v - lb.padY) / lb.r, 0), imageHeight) / imageHeight;
  const result: Detection[] = [];
  for (const k of keep) {
    const l = toX(boxes[k * 4]!);
    const t = toY(boxes[k * 4 + 1]!);
    const r = toX(boxes[k * 4 + 2]!);
    const b = toY(boxes[k * 4 + 3]!);
    if (r - l <= 0 || b - t <= 0) continue;
    result.push({ box: [l, t, r, b], cls: keptCls[k]!, conf: keptScore[k]! });
  }
  return result;
}

/**
 * Greedy NMS: sorts by score and discards boxes with IoU > `iouThreshold` against an already chosen one.
 * `boxes` is flat (x0, y0, x1, y1 per box). Returns indices in descending score order.
 */
export function nonMaxSuppression(boxes: Float64Array, scores: number[], iouThreshold: number): number[] {
  const order = scores.map((_, i) => i).sort((a, b) => scores[b]! - scores[a]!);
  const suppressed = new Array<boolean>(scores.length).fill(false);
  const keep: number[] = [];
  for (let a = 0; a < order.length; a++) {
    const i = order[a]!;
    if (suppressed[i]) continue;
    keep.push(i);
    const ix0 = boxes[i * 4]!;
    const iy0 = boxes[i * 4 + 1]!;
    const ix1 = boxes[i * 4 + 2]!;
    const iy1 = boxes[i * 4 + 3]!;
    const areaI = (ix1 - ix0) * (iy1 - iy0);
    for (let b = a + 1; b < order.length; b++) {
      const j = order[b]!;
      if (suppressed[j]) continue;
      const jx0 = boxes[j * 4]!;
      const jy0 = boxes[j * 4 + 1]!;
      const jx1 = boxes[j * 4 + 2]!;
      const jy1 = boxes[j * 4 + 3]!;
      const iw = Math.min(ix1, jx1) - Math.max(ix0, jx0);
      const ih = Math.min(iy1, jy1) - Math.max(iy0, jy0);
      if (iw <= 0 || ih <= 0) continue;
      const inter = iw * ih;
      const areaJ = (jx1 - jx0) * (jy1 - jy0);
      if (inter / (areaI + areaJ - inter + 1e-9) > iouThreshold) suppressed[j] = true;
    }
  }
  return keep;
}

/** Far above any real picture (a dense one has a few hundred characters). */
const maxPlausibleDetections = 1000;

/**
 * True when a result cannot come from a correct inference. Some phone GPUs compute the model wrong without raising any
 * error: the observed case was thousands of "0" in a regular grid over a photo of a wall.
 */
export function looksBroken(output: Float32Array, detections: readonly Detection[]): boolean {
  if (output.some((v) => !Number.isFinite(v))) return true;
  if (detections.length > maxPlausibleDetections) return true;
  if (detections.length <= 100) return false;
  const perClass = new Map<number, number>();
  for (const d of detections) perClass.set(d.cls, (perClass.get(d.cls) ?? 0) + 1);
  return Math.max(...perClass.values()) > detections.length * 0.9;
}
