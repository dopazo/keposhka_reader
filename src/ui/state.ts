export type ImageSource = 'file' | 'clipboard' | 'drop' | 'camera';

export interface PickedImage {
  blob: Blob;
  source: ImageSource;
  name: string;
}

/** The image handed from Home to Prepare (kept in memory only: images never leave the device). */
let current: PickedImage | null = null;

export function setCurrentImage(image: PickedImage | null): void {
  current = image;
}

export function getCurrentImage(): PickedImage | null {
  return current;
}

import type { Detection } from '../core/types';
import type { Accelerator } from '../inference/protocol';

/** Output of a detection run: the editable list and the working image it refers to. */
export interface TranslationResult {
  detections: Detection[];
  /** Working image (EXIF applied, downscaled, rotated) the detections refer to. */
  image: ImageBitmap;
  /** Detection timing; null when reopened from RECENT (no detection ran). */
  timing: { ms: number; accelerator: Accelerator; angleDegrees: number } | null;
  /** History entry of this translation: set when reopened, or once the first save finishes. */
  historyId: string | null;
}

let result: TranslationResult | null = null;

export function setResult(r: TranslationResult | null): void {
  result = r;
}

export function getResult(): TranslationResult | null {
  return result;
}
