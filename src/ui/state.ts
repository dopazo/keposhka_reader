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
