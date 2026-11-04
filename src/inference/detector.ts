import type { Detection } from '../core/types';
import type { Accelerator, WorkerRequest, WorkerResponse } from './protocol';

export interface DetectionResult {
  detections: Detection[];
  /** Tamaño de la copia de trabajo sobre la que están normalizadas las cajas. */
  width: number;
  height: number;
  ms: number;
  accelerator: Accelerator;
}

export class DetectorError extends Error {}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };

/**
 * Cliente del worker de inferencia. Cada petición lleva un id y falla con `DetectorError` si el worker muere o se
 * llama a `dispose` (nunca se queda colgada).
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
    this.worker!.onerror = (ev) => this.failAll(new DetectorError(`El worker falló: ${ev.message}`));
    this.worker!.onmessageerror = () => this.failAll(new DetectorError('Mensaje del worker ilegible'));
  }

  /** Carga el modelo (una vez). Prueba los aceleradores en orden; por defecto WebGPU y, si falla, WASM. */
  load(opts: { wasmDir: string; modelUrl: string; accelerators?: Accelerator[] }): Promise<Accelerator> {
    // El worker resuelve las rutas relativas respecto a su propio script, así que se envían absolutas.
    const abs = (u: string) => new URL(u, document.baseURI).href;
    this.ready ??= this.send({
      type: 'load',
      wasmDir: abs(opts.wasmDir),
      modelUrl: abs(opts.modelUrl),
      accelerators: opts.accelerators ?? ['webgpu', 'wasm'],
    }).then((r) => (r as Extract<WorkerResponse, { type: 'loaded' }>).accelerator);
    return this.ready;
  }

  async detect(image: Blob): Promise<DetectionResult> {
    if (!this.ready) throw new DetectorError('Llama a load() antes de detect()');
    await this.ready;
    const r = (await this.send({ type: 'detect', image })) as Extract<WorkerResponse, { type: 'detected' }>;
    return { detections: r.detections, width: r.width, height: r.height, ms: r.ms, accelerator: r.accelerator };
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.failAll(new DetectorError('Detector liberado'));
  }

  private send(req: DistributiveOmit<WorkerRequest, 'id'>): Promise<WorkerResponse> {
    if (!this.worker) return Promise.reject(new DetectorError('Detector liberado'));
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
