import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages sirve el sitio en /<repo>/; ajustar al publicar.
  base: './',
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
