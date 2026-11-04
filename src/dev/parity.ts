// Herramienta de desarrollo (no es la app): corre el detector real sobre las imágenes doradas y compara con
// test/golden/detections.json. Uso: `npm run dev` y abrir /parity.html?acc=webgpu (o wasm).
import golden from '../../test/golden/detections.json';
import { Detector } from '../inference/detector';
import type { Accelerator } from '../inference/protocol';
import type { Box, Detection } from '../core/types';

const images = import.meta.glob('../../test/golden/images/*', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>;
const urlOf = (name: string) => images[`../../test/golden/images/${name}`]!;

const iou = (a: Box, b: Box): number => {
  const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (iw <= 0 || ih <= 0) return 0;
  const inter = iw * ih;
  return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
};

const logEl = document.getElementById('log')!;
const log = (s: string) => {
  logEl.textContent += `\n${s}`;
};

async function main() {
  const acc = new URLSearchParams(location.search).get('acc') as Accelerator | null;
  const detector = new Detector();
  const base = import.meta.env.BASE_URL;
  const t0 = performance.now();
  const used = await detector.load({
    wasmDir: `${base}wasm/`,
    modelUrl: `${base}models/keposhka_detector.tflite`,
    accelerators: acc ? [acc] : undefined,
  });
  log(`acelerador: ${used}, carga: ${(performance.now() - t0).toFixed(0)} ms`);

  const rows = [];
  for (const g of golden.images) {
    const blob = await (await fetch(urlOf(g.image))).blob();
    const r = await detector.detect(blob);
    const taken = new Set<number>();
    let matched = 0;
    let clsOk = 0;
    let maxConfDiff = 0;
    for (const e of g.detections as unknown as Detection[]) {
      let best = -1;
      let bestIou = 0.5;
      r.detections.forEach((d, j) => {
        if (taken.has(j)) return;
        const v = iou(e.box, d.box);
        if (v > bestIou) {
          bestIou = v;
          best = j;
        }
      });
      if (best < 0) continue;
      taken.add(best);
      matched++;
      const d = r.detections[best]!;
      if (d.cls === e.cls) clsOk++;
      maxConfDiff = Math.max(maxConfDiff, Math.abs(d.conf - e.conf));
    }
    const row = {
      image: g.image,
      sizeOk: r.width === g.width && r.height === g.height,
      expected: g.detections.length,
      got: r.detections.length,
      matched,
      clsOk,
      maxConfDiff: +maxConfDiff.toFixed(4),
      ms: +r.ms.toFixed(0),
    };
    rows.push(row);
    log(JSON.stringify(row));
  }
  const ok = rows.every((r) => r.sizeOk && r.expected === r.got && r.matched === r.expected && r.clsOk === r.expected);
  log(ok ? 'PARIDAD OK' : 'PARIDAD FALLA');
  detector.dispose();
  (window as unknown as { __parity: unknown }).__parity = { ok, accelerator: used, rows };
}

main().catch((e) => {
  log(`ERROR ${e?.stack ?? e}`);
  (window as unknown as { __parity: unknown }).__parity = { ok: false, error: String(e) };
});
