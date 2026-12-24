/// <reference lib="webworker" />
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import type { CropRect } from '../core/crop';
import { prepareWorkingImage } from '../core/preparation';
import { decodeYoloOutput, letterboxInto, looksBroken, modelInputSize } from '../core/yolo';
import type { Detection } from '../core/types';
import type { Accelerator, WorkerRequest, WorkerResponse } from './protocol';

// LiteRT.js loads its Emscripten glue with `importScripts`, which is unavailable in module workers (the kind Vite
// needs to bundle the worker). We replace it with synchronous XHR (allowed in workers) + global eval.
// (In a module worker `importScripts` exists but throws, so it is always replaced.)
(self as unknown as { importScripts: (...urls: string[]) => void }).importScripts = (...urls) => {
  for (const url of urls) {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', new URL(url, self.location.href).href, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error(`importScripts: ${url} responded ${xhr.status}`);
    (0, eval)(`${xhr.responseText}\n//# sourceURL=${url}`);
  }
};

let model: CompiledModel | null = null;
let accelerator: Accelerator | null = null;
let modelSource = '';
const input = new Float32Array(modelInputSize * modelInputSize * 3);

async function load(wasmDir: string, modelUrl: string, preferred: Accelerator[]): Promise<Accelerator> {
  // The Emscripten glue looks for the .wasm next to the running script, which in a worker is the worker itself (not
  // `wasmDir`, because we evaluate it with eval). `createWasmLib` passes `self.Module` to the factory, so we set
  // `locateFile` here.
  (self as unknown as { Module: { locateFile: (p: string) => string } }).Module = {
    locateFile: (p) => wasmDir + p,
  };
  await loadLiteRt(wasmDir, { jspi: false });
  let lastError: unknown;
  for (const acc of preferred) {
    try {
      model = await loadAndCompile(modelUrl, { accelerator: acc });
      accelerator = acc;
      modelSource = modelUrl;
      return acc;
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(`Could not load the model (${preferred.join(', ')}): ${String(lastError)}`);
}

interface DetectOutput {
  detections: Detection[];
  width: number;
  height: number;
  rgba: ArrayBuffer;
  ms: number;
}

async function detect(blob: Blob, angleDegrees: number, crop: CropRect | null): Promise<DetectOutput> {
  if (!model) throw new Error('The model is not loaded');
  const t0 = performance.now();
  // `from-image` applies the EXIF orientation, like the native codec of the Flutter version.
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  const decoded = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close();
  // Downscale to 4096 and rotate (same order and math as the Flutter version); the boxes refer to this image.
  const { rgba: data, width, height } = prepareWorkingImage(
    { rgba: decoded.data, width: decoded.width, height: decoded.height },
    angleDegrees,
    crop,
  );

  const lb = letterboxInto(data, width, height, input);
  let raw = await infer();
  let detections = decodeYoloOutput(raw, lb, width, height);
  if (accelerator === 'webgpu' && looksBroken(raw, detections)) {
    // This GPU cannot be trusted: repeat on the CPU and stay there.
    console.warn('The GPU result is not plausible; switching to the CPU');
    const cpuModel = await loadAndCompile(modelSource, { accelerator: 'wasm' });
    model.delete();
    model = cpuModel;
    accelerator = 'wasm';
    raw = await infer();
    detections = decodeYoloOutput(raw, lb, width, height);
  }

  return { detections, width, height, rgba: data.buffer as ArrayBuffer, ms: performance.now() - t0 };
}

/** Runs the loaded model on `input` and returns a copy of its raw output. */
async function infer(): Promise<Float32Array> {
  const tensor = new Tensor(input, [1, modelInputSize, modelInputSize, 3]);
  let outputs;
  try {
    outputs = await model!.run(tensor);
  } finally {
    tensor.delete();
  }
  const cpuOut = await outputs[0]!.moveTo('wasm');
  // Copy: the buffer belongs to LiteRT and is freed with `delete`.
  const raw = new Float32Array(cpuOut.toTypedArray() as Float32Array);
  cpuOut.delete();
  for (const t of outputs) if (t !== outputs[0]) t.delete();
  return raw;
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const reply = (msg: WorkerResponse) => (self as DedicatedWorkerGlobalScope).postMessage(msg);
  try {
    if (req.type === 'load') {
      const acc = await load(req.wasmDir, req.modelUrl, req.accelerators);
      reply({ id: req.id, type: 'loaded', accelerator: acc });
    } else {
      const out = await detect(req.image, req.angleDegrees, req.crop);
      // The pixel buffer is transferred, not copied (up to 67 MB).
      (self as DedicatedWorkerGlobalScope).postMessage(
        { id: req.id, type: 'detected', ...out, accelerator: accelerator! } satisfies WorkerResponse,
        [out.rgba],
      );
    }
  } catch (e) {
    reply({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
