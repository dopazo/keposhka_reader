# Keposhka Reader

Lector del alfabeto ficticio **Keposhka** a partir de imágenes, al estilo de Google Lens: detecta cada glifo con un
modelo YOLO, pinta la letra latina encima de la imagen y arma la transcripción. Es una **página web estática**
(HTML/TypeScript, sin servidor) pensada para alojarse en GitHub Pages; la inferencia corre en el navegador.

> Proyecto no oficial, hecho por fans.

## Repositorios relacionados

| Repositorio | Qué es |
|---|---|
| [keposhka_detector_model](https://github.com/dopazo/keposhka_detector_model) | Entrenamiento y exportación del modelo de detección (fuente del `.tflite`). |
| `keposhka_reader_flutter` | Versión nativa (Android y Windows) que funciona sin conexión. Misma lógica, otra base de código. |
| `keposhka_labeling` | Herramienta de etiquetado del dataset. |

## Modelo

La app usa `keposhka_detector.tflite` (FP16, ~18.5 MB) exportado desde
[keposhka_detector_model](https://github.com/dopazo/keposhka_detector_model):

- Entrada: `[1, 1280, 1280, 3]` float32, RGB / 255, con letterbox (relleno gris 114).
- Salida: `[1, 74, 33600]`, canales primero (cx, cy, w, h normalizados al lienzo de 1280 + 70 puntajes de clase).
  El NMS (confianza 0.25, IoU 0.45) se hace en la app.
- 70 clases: A-Z, a-z, 0-9 y los dígrafos CH, GH, SH, TH.

Al copiar el modelo a este repo, anota de qué versión o commit de `keposhka_detector_model` viene.

## Estado

Aún no hay app, solo una prueba de viabilidad (fuera de este repo) con **LiteRT.js** (`@litertjs/core`) cargando el
mismo `.tflite` que la versión Flutter:

| Backend | Paridad con los goldens de la versión Flutter | Inferencia (portátil, 1280x1280) |
|---|---|---|
| WASM (CPU, 1 hilo) | Todas las cajas y clases coinciden (5 imágenes, 505 cajas); diferencia máx. de confianza 0.018 | ~7 s |
| WebGPU | Todas las cajas y clases coinciden; diferencia máx. de confianza 0.052 | ~0.2-0.8 s incluyendo lectura del resultado |

Conclusión: es viable. WebGPU da tiempos aceptables y WASM sirve de respaldo (lento). Pendiente: medir en móviles,
comprobar el fallback cuando no hay WebGPU.

## Núcleo (`src/core/`)

Port a TypeScript, sin dependencias de navegador, de la lógica de la versión Flutter: `yolo.ts` (letterbox,
decodificación y NMS), `grouping.ts` (líneas y palabras, `kLine = 0.6`, `kWord = 0.10`), `transcription.ts`
(transcripción y resumen de calidad), `labels.ts` (70 clases y glifos de la fuente) y `confidence.ts`. Los tests comprueban
agrupación y transcripción contra `test/golden/` (copiados de la versión Flutter: mismas detecciones, mismas líneas y
palabras).

```bash
npm install
npm test          # Vitest
npm run typecheck
```

## Plan

1. ~~Vite + TypeScript y portar el núcleo con tests contra los goldens.~~ Hecho (aún sin UI).
2. ~~Inferencia en un Web Worker (LiteRT.js), con paridad en navegador contra las detecciones doradas.~~ Hecho:
   `src/inference/` (cliente `Detector` + worker; prueba WebGPU y cae a WASM) y la página de desarrollo
   `/parity.html` (`?acc=wasm` o `?acc=webgpu`; con `npm run dev`). Ambos backends dan paridad total. Tiempos medidos
   en el portátil: WebGPU ~200 ms por imagen tras la primera (~3 s por compilar shaders), WASM ~3 s.
   LiteRT.js usa `importScripts` y `locateFile` relativos al script; el worker lo adapta (ver `worker.ts`).
3. Overlay (Canvas/SVG), corrección manual, historial en IndexedDB, guardar PNG, pegar y arrastrar y soltar.
4. Despliegue en GitHub Pages (con `base` configurado y service worker para uso sin conexión tras la primera carga).
