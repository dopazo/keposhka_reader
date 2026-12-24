import { el } from './dom';
import { firstImage } from './imageFile';
import type { ImageSource } from './state';
import { showToast } from './toast';

export type ImageHandler = (file: File, source: ImageSource) => void;

/** Picks one image from a `FileList`/`File[]`, or reports that there is none. */
function handleFiles(files: Iterable<File>, source: ImageSource, onImage: ImageHandler): void {
  const image = firstImage(files);
  if (!image) {
    showToast('Images only: JPG, PNG, WEBP, BMP, GIF or AVIF');
    return;
  }
  onImage(image, source);
}

/** Hidden `<input type=file>` opened by a button. `capture` asks mobile browsers for the camera. */
export function createFilePicker(onImage: ImageHandler, camera: boolean): { open: () => void; element: HTMLInputElement } {
  const input = el('input', { type: 'file', accept: 'image/*', hidden: '' });
  if (camera) input.setAttribute('capture', 'environment');
  input.addEventListener('change', () => {
    if (input.files?.length) handleFiles(Array.from(input.files), camera ? 'camera' : 'file', onImage);
    input.value = ''; // allow choosing the same file again
  });
  return { open: () => input.click(), element: input };
}

/** Clipboard button: needs a permission prompt, so Ctrl+V is the main path and this a fallback. */
export async function pasteFromClipboardApi(onImage: ImageHandler): Promise<void> {
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) {
        const blob = await item.getType(type);
        return onImage(new File([blob], 'pasted-image', { type }), 'clipboard');
      }
    }
    showToast('The clipboard has no image');
  } catch {
    showToast('Cannot read the clipboard here. Press Ctrl+V instead');
  }
}

/**
 * Global paste and drag-and-drop listeners for the Home screen. `onIntent` runs as soon as a file is on its way (dragged
 * over the page or pasted). Returns the cleanup function.
 */
export function bindGlobalImageInput(onImage: ImageHandler, overlay: HTMLElement, onIntent: () => void): () => void {
  const onPaste = (e: ClipboardEvent) => {
    const files = e.clipboardData?.files;
    if (!files?.length) return; // text paste: ignore
    e.preventDefault();
    onIntent();
    handleFiles(Array.from(files), 'clipboard', onImage);
  };

  let depth = 0; // dragenter/leave fire for every child element
  const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
  const onEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    onIntent();
    depth++;
    overlay.classList.add('active');
  };
  const onOver = (e: DragEvent) => {
    if (hasFiles(e)) e.preventDefault(); // required for drop to fire
  };
  const onLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.classList.remove('active');
  };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.classList.remove('active');
    handleFiles(Array.from(e.dataTransfer?.files ?? []), 'drop', onImage);
  };

  document.addEventListener('paste', onPaste);
  document.addEventListener('dragenter', onEnter);
  document.addEventListener('dragover', onOver);
  document.addEventListener('dragleave', onLeave);
  document.addEventListener('drop', onDrop);
  return () => {
    document.removeEventListener('paste', onPaste);
    document.removeEventListener('dragenter', onEnter);
    document.removeEventListener('dragover', onOver);
    document.removeEventListener('dragleave', onLeave);
    document.removeEventListener('drop', onDrop);
  };
}
