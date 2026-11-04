import type { Detection } from '../core/types';
import { addHistory, updateHistory } from './historyStore';
import type { TranslationResult } from './state';

const editDebounceMs = 1000;

/** The most recent write in flight, across sessions: Home waits for it so RECENT shows what was just saved. */
let lastWrite: Promise<void> = Promise.resolve();
export const whenHistorySettled = (): Promise<void> => lastWrite;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))), type, quality));

/**
 * Saves one open translation to RECENT: creates the entry once (working image + thumbnail + detections) and then
 * updates it after every edit (debounced, flushed on leave). Writes go through a queue, so creating always happens
 * before updating and the last edit wins.
 *
 * `renderThumb` and the canvas encodes are started synchronously inside `save`, while the canvases are still alive,
 * and the slow part (encoding, IndexedDB) runs afterwards: leaving the screen cannot corrupt a pending save.
 */
export class HistorySession {
  private queue: Promise<void> = Promise.resolve();
  private imageBlob: Promise<Blob> | null = null;
  private timer: number | undefined;
  private pending: readonly Detection[] | null = null;
  private created: boolean;

  constructor(
    private readonly result: TranslationResult,
    private readonly base: HTMLCanvasElement,
    private readonly renderThumb: () => HTMLCanvasElement,
  ) {
    this.created = result.historyId !== null; // a reopened entry already exists
  }

  /** An edit happened: save it after a pause (consecutive corrections collapse into one write). */
  scheduleEdit(detections: readonly Detection[]): void {
    this.pending = detections;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), editDebounceMs);
  }

  /** Saves what is pending now. */
  flush(): void {
    clearTimeout(this.timer);
    const p = this.pending;
    this.pending = null;
    if (p) this.save(p);
  }

  /** Creates the entry for a new translation (no-op if it already exists or is being created). */
  ensureCreated(detections: readonly Detection[]): void {
    if (!this.created) this.save(detections);
  }

  private save(detections: readonly Detection[]): void {
    if (detections.length === 0) return;
    const thumb = toBlob(this.renderThumb(), 'image/jpeg', 0.85);
    if (!this.created) {
      this.created = true;
      this.imageBlob = toBlob(this.base, 'image/jpeg', 0.9); // q 0.9: ~2-4 MB at 4096 px instead of 15-30 MB of PNG
    }
    const imageBlob = this.imageBlob;
    this.queue = this.queue
      .then(async () => {
        const t = await thumb;
        const id = this.result.historyId;
        if (id && (await updateHistory(id, { thumb: t, detections }))) return;
        // New, or the entry was dropped for age while it was open: (re)create it if we still have the image.
        if (!imageBlob) return;
        this.result.historyId = await addHistory({ image: await imageBlob, thumb: t, detections });
      })
      .catch((e) => console.warn('Could not save to RECENT:', e));
    lastWrite = this.queue;
  }
}
