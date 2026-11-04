import { highConfidence, lowConfidence } from '../core/confidence';
import { keposhkaChar } from '../core/labels';
import { absoluteBox, wordPanel, type Rect } from '../core/overlay';
import { labelOf, type Detection, type TextLine } from '../core/types';

/** Blur sigma in pixels of the working image (not of the screen): it does not change with zoom and matches the export. */
export const blurSigma = 12;
/** Opacity of the black panel over the blur: always present, guarantees contrast. */
export const panelOpacity = 0.6;

const letterShare = 0.68;
const colors = {
  high: '#9ccb64',
  medium: '#e2b44a',
  low: '#f0585b',
  cream: '#f5f0e6',
  glyph: 'rgb(245 240 230 / 0.65)',
};

/** Canvas ignores `font-display`: the fonts must be loaded before the first paint or the fallback sticks. */
export async function loadOverlayFonts(): Promise<void> {
  await Promise.all([document.fonts.load('700 64px Oswald'), document.fonts.load('64px Keposhka')]);
}

export const confidenceColor = (conf: number): string =>
  conf > highConfidence ? colors.high : conf >= lowConfidence ? colors.medium : colors.low;

interface CharPaint {
  letter: string;
  letterSize: number;
  letterY: number;
  glyph: string;
  glyphSize: number;
  glyphY: number;
  cx: number;
  color: string;
  mark: Rect | null;
}

/** Overlay composition in image pixels: one panel per word and one letter + glyph per character. */
export interface OverlayScene {
  width: number;
  height: number;
  panels: Rect[];
  chars: CharPaint[];
}

/**
 * Font size that makes `text` fit `maxW` x `maxH`. Starts at `maxH` (Flutter uses `height: 1`, so the line box equals
 * the font size) and shrinks when the text is wider than `maxW`.
 */
function fitSize(ctx: OffscreenCanvasRenderingContext2D, text: string, font: (size: number) => string, maxW: number, maxH: number): number {
  const size = Math.max(maxH, 1);
  ctx.font = font(size);
  const w = ctx.measureText(text).width;
  return w > maxW ? Math.max(size * (maxW / w), 1) : size;
}

const letterFont = (size: number) => `700 ${size}px Oswald, 'Arial Narrow', sans-serif`;
const glyphFont = (size: number) => `${size}px Keposhka, sans-serif`;

export function buildScene(detections: readonly Detection[], lines: readonly TextLine[], width: number, height: number): OverlayScene {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
  const panels: Rect[] = [];
  const chars: CharPaint[] = [];
  for (const line of lines) {
    for (const word of line) {
      panels.push(wordPanel(word, detections, width, height));
      for (const i of word) {
        const d = detections[i]!;
        const box = absoluteBox(d, width, height);
        const bw = box.right - box.left;
        const bh = box.bottom - box.top;
        const label = labelOf(d);
        const glyph = keposhkaChar(label);
        const mark = bh * 0.14;
        chars.push({
          letter: label,
          // A digraph may overflow its box a little; the word panel covers it.
          letterSize: fitSize(ctx, label, letterFont, bw * 1.15, bh * letterShare),
          letterY: box.top + (bh * letterShare) / 2,
          glyph,
          glyphSize: fitSize(ctx, glyph, glyphFont, bw, bh * (1 - letterShare) * 0.9),
          glyphY: box.top + bh * letterShare + (bh * (1 - letterShare)) / 2,
          cx: (box.left + box.right) / 2,
          color: d.edited ? colors.cream : confidenceColor(d.conf),
          mark: d.edited ? { left: box.right - mark, top: box.top, right: box.right, bottom: box.top + mark } : null,
        });
      }
    }
  }
  return { width, height, panels, chars };
}

/**
 * Paints the overlay (blur crops, dark panels, letters) on `ctx`, in image pixels. The same function draws the live
 * canvas and the PNG export, so they match by construction. `blurred` is null while the blur is being computed.
 */
export function paintScene(ctx: CanvasRenderingContext2D, scene: OverlayScene, blurred: CanvasImageSource | null): void {
  const { width, height } = scene;
  for (const p of scene.panels) {
    if (blurred) {
      const l = Math.max(p.left, 0);
      const t = Math.max(p.top, 0);
      const r = Math.min(p.right, width);
      const b = Math.min(p.bottom, height);
      if (r > l && b > t) ctx.drawImage(blurred, l, t, r - l, b - t, l, t, r - l, b - t);
    }
    ctx.fillStyle = `rgb(0 0 0 / ${panelOpacity})`;
    ctx.fillRect(p.left, p.top, p.right - p.left, p.bottom - p.top);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of scene.chars) {
    ctx.fillStyle = c.color;
    ctx.font = letterFont(c.letterSize);
    ctx.fillText(c.letter, c.cx, c.letterY);
    ctx.fillStyle = colors.glyph;
    ctx.font = glyphFont(c.glyphSize);
    ctx.fillText(c.glyph, c.cx, c.glyphY);
    if (c.mark) {
      ctx.fillStyle = colors.cream;
      ctx.fillRect(c.mark.left, c.mark.top, c.mark.right - c.mark.left, c.mark.bottom - c.mark.top);
    }
  }
}

/** Whether this browser applies `ctx.filter` (older Safari silently ignores it). */
function supportsCanvasFilter(): boolean {
  const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
  ctx.filter = 'blur(1px)';
  return ctx.filter === 'blur(1px)';
}

/**
 * Blurred copy of the image at full resolution, computed once. The edges are extended before blurring (like Flutter's
 * `TileMode.clamp`), otherwise the blur would fade to transparent at the margins. Returns null if the browser has no
 * canvas filter: the dark panel alone still guarantees contrast.
 */
export function blurImage(source: CanvasImageSource & { width: number; height: number }, sigma = blurSigma): HTMLCanvasElement | null {
  if (!supportsCanvasFilter()) return null;
  const { width: w, height: h } = source;
  const pad = Math.ceil(sigma * 3);

  const padded = document.createElement('canvas');
  padded.width = w + 2 * pad;
  padded.height = h + 2 * pad;
  const p = padded.getContext('2d')!;
  p.drawImage(source, pad, pad);
  // Stretch the outermost row/column of pixels into the margins, corners included.
  p.drawImage(source, 0, 0, 1, h, 0, pad, pad, h);
  p.drawImage(source, w - 1, 0, 1, h, pad + w, pad, pad, h);
  p.drawImage(source, 0, 0, w, 1, pad, 0, w, pad);
  p.drawImage(source, 0, h - 1, w, 1, pad, pad + h, w, pad);
  p.drawImage(source, 0, 0, 1, 1, 0, 0, pad, pad);
  p.drawImage(source, w - 1, 0, 1, 1, pad + w, 0, pad, pad);
  p.drawImage(source, 0, h - 1, 1, 1, 0, pad + h, pad, pad);
  p.drawImage(source, w - 1, h - 1, 1, 1, pad + w, pad + h, pad, pad);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const o = out.getContext('2d')!;
  o.filter = `blur(${sigma}px)`; // the CSS argument is the standard deviation
  o.drawImage(padded, -pad, -pad);
  padded.width = 0; // release the temporary canvas right away
  return out;
}
