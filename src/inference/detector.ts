import type { CropRect } from '../core/crop';
import type { Detection } from '../core/types';
import type { Accelerator, WorkerRequest, WorkerResponse } from './protocol';

export interface DetectionResult {
  detections: Detection[];
  /** Size of the working image the boxes are normalized to. */
  width: number;
  height: number;
  /** The working image (EXIF applied, downscaled, rotated): what the detections refer to and what the overlay draws on. */
  image: ImageData;
  ms: number;
  accelerator: Accelerator;
}

export class DetectorError extends Error {}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };

/**
 * Client of the inference worker. Every request carries an id and fails with `DetectorError` if the worker dies or
 * `dispose` is called (it never hangs).
 */
export class Detector {
  private worker: Worker | null = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private ready: Promise<Accelerator> | null = null;

  constructor() {
    this.worker!.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const p = this.pending.get(ev.data.id);
      if (!p) return;
      this.pending.delete(ev.data.id);
      if (ev.data.type === 'error') p.reject(new DetectorError(ev.data.message));
      else p.resolve(ev.data);
    };
    this.worker!.onerror = (ev) => this.failAll(new DetectorError(`Worker failed: ${ev.message}`));
    this.worker!.onmessageerror = () => this.failAll(new DetectorError('Unreadable message from worker'));
  }

  /** Loads the model (once). Tries the accelerators in order; WebGPU by default and, if that fails, WASM. */
  load(opts: { wasmDir: string; modelUrl: string; accelerators?: Accelerator[] }): Promise<Accelerator> {
    // The worker resolves relative paths against its own script, so absolute ones are sent.
    const abs = (u: string) => new URL(u, document.baseURI).href;
    this.ready ??= this.send({
      type: 'load',
      wasmDir: abs(opts.wasmDir),
      modelUrl: abs(opts.modelUrl),
      accelerators: opts.accelerators ?? ['webgpu', 'wasm'],
    }).then((r) => (r as Extract<WorkerResponse, { type: 'loaded' }>).accelerator);
    return this.ready;
  }

  /** `angleDegrees`: manual rotation, positive = clockwise; applied after downscaling (see `prepareWorkingImage`). */
  /** `crop`: fraction of the rotated canvas to keep (see `CropRect`); null for the whole image. */
  async detect(image: Blob, angleDegrees = 0, crop: CropRect | null = null): Promise<DetectionResult> {
    if (!this.ready) throw new DetectorError('Call load() before detect()');
    await this.ready;
    const r = (await this.send({ type: 'detect', image, angleDegrees, crop })) as Extract<WorkerResponse, { type: 'detected' }>;
    const pixels = new ImageData(new Uint8ClampedArray(r.rgba), r.width, r.height);
    return { detections: r.detections, width: r.width, height: r.height, image: pixels, ms: r.ms, accelerator: r.accelerator };
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.failAll(new DetectorError('Detector disposed'));
  }

  private send(req: DistributiveOmit<WorkerRequest, 'id'>): Promise<WorkerResponse> {
    if (!this.worker) return Promise.reject(new DetectorError('Detector disposed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ ...req, id } as WorkerRequest);
    });
  }

  private failAll(e: Error): void {
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }
}
