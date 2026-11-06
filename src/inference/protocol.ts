import type { CropRect } from '../core/crop';
import type { Detection } from '../core/types';

export type Accelerator = 'webgpu' | 'wasm';

export type WorkerRequest =
  | { id: number; type: 'load'; wasmDir: string; modelUrl: string; accelerators: Accelerator[] }
  | { id: number; type: 'detect'; image: Blob; angleDegrees: number; crop: CropRect | null };

export type WorkerResponse =
  | { id: number; type: 'loaded'; accelerator: Accelerator }
  | { id: number; type: 'detected'; detections: Detection[]; width: number; height: number; rgba: ArrayBuffer; ms: number; accelerator: Accelerator }
  | { id: number; type: 'error'; message: string };
