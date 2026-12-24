import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

/** Not part of the site the service worker serves. */
const ignored = [/\.map$/, /(^|\/)sw\.js$/, /LICENSES\.md$/, /(^|\/)og\.png$/];
/** Large files (model, LiteRT wasm): downloaded when a picture is first read, not on the first visit. */
const onDemand = /^(models|wasm)\//;

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

/**
 * Writes `dist/sw.js` after the build: the template plus the list of files to precache (app shell and fonts) and a version hash of their contents, so every change to the site ships a new cache.
 */
export function precacheServiceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'precache-service-worker',
    apply: 'build',
    configResolved: (config) => {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = listFiles(outDir)
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => !ignored.some((re) => re.test(f)))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const precache = ['./', ...files.filter((f) => !onDemand.test(f))]; // './' is the navigation to the site root
      const template = readFileSync('scripts/sw.template.js', 'utf8');
      const sw = template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__PRECACHE__', JSON.stringify(precache));
      writeFileSync(join(outDir, 'sw.js'), sw);
      console.log(`sw.js: precaching ${precache.length} files`);
    },
  };
}
