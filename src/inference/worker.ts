/// <reference lib="webworker" />
import { loadAndCompile, loadLiteRt, Tensor, type CompiledModel } from '@litertjs/core';
import { decodeYoloOutput, letterboxInto, modelInputSize } from '../core/yolo';
import type { Detection } from '../core/types';
import type { Accelerator, WorkerRequest, WorkerResponse } from './protocol';

// LiteRT.js carga su glue de Emscripten con `importScripts`, que no existe en workers de tipo módulo (los que Vite
// necesita para empaquetar el worker). Lo sustituimos por XHR síncrono (permitido en workers) + evaluación global.
// (En un worker de módulo `importScripts` existe pero lanza, así que se sustituye siempre.)
(self as unknown as { importScripts: (...urls: string[]) => void }).importScripts = (...urls) => {
  for (const url of urls) {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', new URL(url, self.location.href).href, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error(`importScripts: ${url} respondió ${xhr.status}`);
    (0, eval)(`${xhr.responseText}\n//# sourceURL=${url}`);
  }
};

let model: CompiledModel | null = null;
let accelerator: Accelerator | null = null;
const input = new Float32Array(modelInputSize * modelInputSize * 3);

async function load(wasmDir: string, modelUrl: string, preferred: Accelerator[]): Promise<Accelerator> {
  // El glue de Emscripten busca el .wasm junto al script que se ejecuta, que en un worker es el propio worker (no
  // `wasmDir`, porque lo evaluamos con eval). `createWasmLib` pasa `self.Module` a la fábrica, así que fijamos aquí
  // `locateFile`.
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
  throw new Error(`No se pudo cargar el modelo (${preferred.join(', ')}): ${String(lastError)}`);
}

async function detect(blob: Blob): Promise<{ detections: Detection[]; width: number; height: number; ms: number }> {
  if (!model) throw new Error('El modelo no está cargado');
  const t0 = performance.now();
  // `from-image` aplica la orientación EXIF, igual que el codec nativo de la versión Flutter.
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
  // Copia: el buffer pertenece a LiteRT y se libera con `delete`.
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
