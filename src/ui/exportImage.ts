import { paintScene, type OverlayScene } from './render';

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the PNG'))), 'image/png'));

/**
 * PNG at the working image's resolution. `scene` null gives the plain original (already downscaled and rotated, not
 * the input file, so the two saved images match pixel by pixel). The translation uses the same `paintScene` as the
 * live canvas, so what you save is what you see.
 */
export async function renderPng(image: ImageBitmap, scene: OverlayScene | null, blurred: CanvasImageSource | null): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  try {
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    if (scene) paintScene(ctx, scene, blurred);
    return await toPng(canvas);
  } finally {
    canvas.width = 0; // release the (possibly 60+ MB) canvas as soon as the PNG is encoded
  }
}

/** Triggers a download through a temporary link (works from a blob, no server involved). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
