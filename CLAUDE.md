# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Keposhka Reader is a static web app (TypeScript + Vite, no backend) that reads text in the fictional "Keposhka" language from images using YOLO-based character detection (similar to Google Lens). Inference runs in the browser with LiteRT.js. It is meant to be hosted on GitHub Pages and to work offline after the first load.

Sibling repos (all under `../`): `keposhka_reader_flutter` (native Android/Windows version, currently still in the folder `keposhka_translator`; the source of the logic and goldens ported here), `keposhka-detector-model` (training and export of the model; GitHub: https://github.com/dopazo/keposhka_detector_model), `keposhka_labeling` (dataset labeling). Whenever the grouping algorithm, constants or model contract change, they must change in the Flutter version and in `tool/calibrate_grouping.py` too, and the goldens must be regenerated there.

Status: core, inference worker, app shell and Home exist (`src/ui/`: plain TS + DOM, no framework; `route.ts`/`imageFile.ts` are pure and tested). Prepare, the translation view, PNG export and RECENT are done; per-character accessibility, offline (service worker) and the Pages workflow are done, published at https://dopazo.github.io/keposhka_reader/ (see the plan in `README.md`).

## Commands

```bash
npm install            # also runs scripts/copy-wasm.mjs (copies LiteRT wasm to public/wasm, gitignored)
npm run dev            # Vite dev server; /parity.html?acc=webgpu|wasm runs the real detector against the goldens
npm test               # Vitest (src/**/*.test.ts), node environment, no browser
npm run typecheck      # tsc --noEmit
npm run build          # typecheck + vite build
```

The Vitest tests cover only the pure core. Detector parity needs a real browser: open `/parity.html` and check the page prints `PARIDAD OK` (or read `window.__parity`).

## Architecture

- `src/core/`: pure TypeScript, no DOM, unit-testable. `yolo.ts` (letterbox, decode, NMS), `grouping.ts` (lines/words), `transcription.ts` (transcription + quality summary), `labels.ts` (70 classes, digraph font glyphs), `confidence.ts` (display cut-offs), `types.ts`.
- `src/core/preparation.ts`: working image (downscale to 4096, manual rotation, gray 114 fill), port of Flutter's `image_preparation.dart`; it runs in the worker, in this order: EXIF decode, downscale so the rotated canvas fits, rotate.
- `src/core/crop.ts`: crop rectangle (fraction of the rotated canvas), handle dragging, pixel window. Applied in the worker before the 4096 cap, so cropping a small area of a big photo keeps full detail; changing the angle resets the crop.
- `src/core/editState.ts` (immutable edit + undo/redo), `overlay.ts` (word panels, hit test, reading order), `zoom.ts` (pan/zoom clamping): pure and tested. `src/ui/render.ts` draws the overlay (`paintScene`, also meant for the PNG export) and computes the blur once at image resolution (sigma 12) with canvas `filter`; canvas text needs `document.fonts.load` first.
- Accessibility: `src/core/accessibility.ts` (labels, order navigation). In the translation view each detection has an invisible `button.char` over the canvas (pointer-events off; roving tabindex; arrows/Home/End move in reading order). Space only means "hold to verify" when keyboard focus is not on a control, so buttons keep native Space.
- RECENT: `src/core/history.ts` (pure: detection (de)serialization, trim to 20, date formats), `src/ui/historyStore.ts` (IndexedDB: `meta` + `images` stores; image as JPEG q0.9, thumbnail 256 px), `src/ui/historySession.ts` (create once, debounced updates, ordered write queue; thumbnails are rendered synchronously before canvases are freed). PNG export is `src/ui/exportImage.ts` and reuses `paintScene`.
- `src/inference/`: `Detector` (main-thread client, ids per request, fails with `DetectorError` if the worker dies or is disposed, never hangs), `worker.ts` (decode image, letterbox, run model, decode boxes), `protocol.ts` (messages).
- `src/dev/parity.ts` + `parity.html`: development tool, not the app.
- `test/golden/`: copied from the Flutter repo (`detections.json`, `grouping.json`, `images/`). Do not edit by hand.
- `public/models/keposhka_detector.tflite`: copied from `keposhka-detector-model/exports/`. Note in the README which model commit it comes from when it is replaced.

### Model contract

- Input `[1, 1280, 1280, 3]` float32 RGB /255, letterboxed with gray 114; the model is trained at 1280 (at 640 accuracy drops sharply).
- Output `[1, 74, 33600]` channels-first (cx, cy, w, h normalized to the 1280 canvas + 70 class scores); NMS is done in the app (conf 0.25, IoU 0.45).
- Display cut-offs: green > 0.80, red < 0.50 (`confidence.ts`); they drive colors, counters and the `?` in the transcription.
- Classes: 70 (0-9, A-Z, a-z, digraphs CH, GH, SH, TH). Digraph glyphs in the Keposhka font: CH/ch `(` `)`, GH/gh `\` `|`, TH/th `[` `]`, SH/sh `{` `}`.

### Things that are easy to get wrong

- Decode with `createImageBitmap(blob, { imageOrientation: 'from-image' })` (applies EXIF). The Flutter version found that a different JPEG decoder can shift confidences by up to 0.35; keep the browser's native decoder and never resize with canvas smoothing: the bilinear resize is done by hand in `letterboxInto` (OpenCV `INTER_LINEAR` convention, no antialias) to match Ultralytics.
- Grouping works in pixels of the working image, not in normalized coordinates (boxes are normalized by width and height separately).
- LiteRT.js inside a module worker: `importScripts` throws there and the Emscripten glue looks for the `.wasm` next to the running script. `worker.ts` replaces `importScripts` (sync XHR + global eval) and sets `self.Module.locateFile`. URLs sent to the worker must be absolute (`Detector.load` resolves them). Re-check this if `@litertjs/core` is upgraded.
- LiteRT.js tensors are manually managed: call `.delete()` on inputs and outputs. The output buffer belongs to LiteRT, so copy it before deleting.
- WebGPU's first inference includes shader compilation (~3 s); later ones take ~200 ms. WASM (single thread, GitHub Pages cannot set COOP/COEP headers) takes ~3 s. Confidence differs from the reference by up to ~0.05 on WebGPU (FP16) without changing boxes or classes.
- Vite `base` is `./` and works under `https://<user>.github.io/<repo>/` as is. There are no server fallbacks on Pages: keep hash routing.
- Offline: `scripts/precache-plugin.ts` writes `dist/sw.js` at build (version = hash of the precached files). Do not put the placeholder names of `scripts/sw.template.js` in its comments (they are replaced by plain string substitution). Check with `npm run build && npm run preview`, wait for the worker to activate, stop the server and reload.

## Conventions

- Documents in Markdown.
- Do not commit `node_modules/`, `dist/` or `public/wasm/`.
- Unofficial fan project: keep the "not official" notice in the README and the site.
