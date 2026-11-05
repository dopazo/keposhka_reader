# Keposhka Reader

Reads the fictional **Keposhka** alphabet from images, Google Lens style: a YOLO model detects every glyph, the Latin
letter is drawn on top of the image and the transcription is built. It is a **static web page** (HTML/TypeScript, no
server) meant to be hosted on GitHub Pages; inference runs in your browser, so images never leave your device.

> Unofficial fan project.

## Related repositories

| Repository | What it is |
|---|---|
| [keposhka_detector_model](https://github.com/dopazo/keposhka_detector_model) | Training and export of the detection model (source of the `.tflite`). |
| `keposhka_reader_flutter` | Native version (Android and Windows) that works fully offline. Same logic, different codebase. |
| `keposhka_labeling` | Dataset labeling tool. |

## Model

The app uses `keposhka_detector.tflite` (FP16, ~18.5 MB) exported from
[keposhka_detector_model](https://github.com/dopazo/keposhka_detector_model):

- Input: `[1, 1280, 1280, 3]` float32, RGB / 255, letterboxed (gray 114 padding).
- Output: `[1, 74, 33600]`, channels first (cx, cy, w, h normalized to the 1280 canvas + 70 class scores). NMS
  (confidence 0.25, IoU 0.45) is done in the app.
- 70 classes: A-Z, a-z, 0-9 and the digraphs CH, GH, SH, TH.

When the model file in this repo is replaced, note which version or commit of `keposhka_detector_model` it comes from.

## Status

The core logic, the in-browser detector and the app shell + Home screen (`src/ui/`, brutalist theme, image input by file, paste, drag and drop and camera, hash routing) the Prepare screen (manual rotation, model loading state, detection, errors) and the translation view (overlay, zoom, tap-to-correct, undo/redo, hold-to-verify, transcription, quality counters, APPROVED stamp) are done. Save as PNG and RECENT (last 20, in IndexedDB, with corrections; reopening skips detection) are done. The overlay is a canvas, so each character also has a real button (reading order, roving tab stop, arrow keys, spoken label with confidence). Offline support and deployment are still to build.

- **Core** (`src/core/`): TypeScript port, free of browser dependencies, of the Flutter version's logic: `yolo.ts`
  (letterbox, decoding, NMS), `grouping.ts` (lines and words, `kLine = 0.6`, `kWord = 0.10`), `transcription.ts`
  (transcription and quality summary), `labels.ts` (70 classes and font glyphs) and `confidence.ts`. Tests check
  grouping and transcription against `test/golden/` (copied from the Flutter version: same detections, same lines and
  words).
- **Detector** (`src/inference/`): `Detector` client plus a Web Worker running [LiteRT.js](https://ai.google.dev/edge/litert/web)
  (`@litertjs/core`). It tries WebGPU and falls back to WASM. The development page `/parity.html` runs it on the golden
  images; with both backends every box and class matches the reference (5 images, 505 boxes).

| Backend | Max confidence difference vs. reference | Inference time (laptop, 1280x1280) |
|---|---|---|
| WebGPU | 0.052 (FP16) | ~200 ms per image after the first (~3 s to compile shaders) |
| WASM (CPU, single thread) | 0.018 | ~3 s |

Still to measure: phones, and the fallback in browsers without WebGPU.

## Development

```bash
npm install
npm run dev       # then open /parity.html?acc=webgpu (or acc=wasm)
npm test          # Vitest
npm run typecheck
```

## Plan

1. ~~TypeScript core with tests against the goldens.~~ Done.
2. ~~Detector in a Web Worker with in-browser parity.~~ Done.
3. Overlay (Canvas/SVG), manual correction, history in IndexedDB, save as PNG, paste and drag and drop.
4. Deploy to GitHub Pages (`base` configured, service worker for offline use after the first load).
