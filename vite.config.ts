import { defineConfig } from 'vitest/config';
import { precacheServiceWorker } from './scripts/precache-plugin.ts';

export default defineConfig({
  // Relative base: the same build works on https://<user>.github.io/<repo>/, on a custom domain or opened from any
  // folder, because the app uses hash routing and loads everything relative to the page.
  base: './',
  worker: { format: 'es' },
  plugins: [precacheServiceWorker()],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
