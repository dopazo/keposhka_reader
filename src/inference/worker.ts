/// <reference lib="webworker" />
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import { decodeYoloOutput, letterboxInto, modelInputSize } from '../core/yolo';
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
      return acc;
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(`Could not load the model (${preferred.join(', ')}): ${String(lastError)}`);
}

async function detect(blob: Blob): Promise<{ detections: Detection[]; width: number; height: number; ms: number }> {
  if (!model) throw new Error('The model is not loaded');
  const t0 = performance.now();
  // `from-image` applies the EXIF orientation, like the native codec of the Flutter version.
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const { width, height } = bitmap;
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, width, height);

  const lb = letterboxInto(data, width, height, input);
  const tensor = new Tensor(input, [1, modelInputSize, modelInputSize, 3]);
  let outputs;
  try {
    outputs = await model.run(tensor);
  } finally {
    tensor.delete();
  }
  const cpuOut = await outputs[0]!.moveTo('wasm');
  // Copy: the buffer belongs to LiteRT and is freed with `delete`.
  const raw = new Float32Array(cpuOut.toTypedArray() as Float32Array);
  cpuOut.delete();
  for (const t of outputs) if (t !== outputs[0]) t.delete();

  return { detections: decodeYoloOutput(raw, lb, width, height), width, height, ms: performance.now() - t0 };
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const reply = (msg: WorkerResponse) => (self as DedicatedWorkerGlobalScope).postMessage(msg);
  try {
    if (req.type === 'load') {
      const acc = await load(req.wasmDir, req.modelUrl, req.accelerators);
      reply({ id: req.id, type: 'loaded', accelerator: acc });
    } else {
      reply({ id: req.id, type: 'detected', ...(await detect(req.image)), accelerator: accelerator! });
    }
  } catch (e) {
    reply({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
