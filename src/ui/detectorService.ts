import type { CropRect } from '../core/crop';
import { Detector, DetectorError, type DetectionResult } from '../inference/detector';

let detector: Detector | null = null;
let loading: Promise<unknown> | null = null;

function create(): Detector {
  const d = new Detector();
  const base = import.meta.env.BASE_URL;
  // Remember the in-flight load so a second caller waits for it instead of starting another.
  loading = d.load({ wasmDir: `${base}wasm/`, modelUrl: `${base}models/keposhka_detector.tflite` });
  // Surfaced by whoever awaits `ensureDetectorReady`. Dropping the failed detector means an early download that failed
  // (no connection yet) does not turn into an error on the next screen.
  loading.catch(() => {
    if (detector !== d) return;
    d.dispose();
    detector = null;
  });
  return d;
}

/** Starts loading the model (idempotent). Call early so it overlaps with whatever the user is doing. */
export function preloadDetector(): void {
  detector ??= create();
}

/** Resolves when the model is loaded; if the last attempt failed it starts a fresh one (RETRY). */
export async function ensureDetectorReady(): Promise<void> {
  preloadDetector();
  try {
    await loading;
  } catch (e) {
    detector?.dispose();
    detector = null;
    throw e;
  }
}

export async function runDetection(image: Blob, angleDegrees: number, crop: CropRect | null): Promise<DetectionResult> {
  await ensureDetectorReady();
  return detector!.detect(image, angleDegrees, crop);
}

/** A message for the user; the worker's own text is kept as technical detail. */
export function describeError(e: unknown): { title: string; detail: string } {
  const detail = e instanceof Error ? e.message : String(e);
  if (e instanceof DetectorError && /load the model|importScripts|wasm/i.test(detail)) {
    return { title: 'Could not load the model', detail };
  }
  if (/decode|createImageBitmap|source image/i.test(detail)) {
    return { title: 'Could not read this image', detail };
  }
  return { title: 'Detection failed', detail };
}
