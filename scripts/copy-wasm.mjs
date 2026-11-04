// Copia los .wasm/.js de LiteRT.js a public/wasm (se sirven como estáticos; no se versionan).
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('public/wasm', { recursive: true });
cpSync('node_modules/@litertjs/core/wasm', 'public/wasm', { recursive: true });
console.log('LiteRT wasm copiado a public/wasm');
