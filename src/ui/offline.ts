import { showToast } from './toast';

/**
 * Registers the service worker (production only: in dev it would cache stale modules). It caches the app, the model and
 * the LiteRT wasm so the site works offline after the first load.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // A version that was already waiting when the app was opened is applied now: nothing is in progress yet, and the
        // toast that offered it is long gone.
        if (reg.waiting && navigator.serviceWorker.controller) reg.waiting.postMessage('SKIP_WAITING');
        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          next?.addEventListener('statechange', () => {
            if (next.state !== 'installed') return;
            if (navigator.serviceWorker.controller) {
              // A new version is ready; the old one keeps running until the user agrees (a reload mid-edit would lose work).
              showToast('A new version is available', {
                ms: 60_000,
                action: { label: 'Reload', run: () => next.postMessage('SKIP_WAITING') },
              });
            } else {
              showToast('Ready to work offline', { ms: 4000 });
            }
          });
        });
      })
      .catch((e) => console.warn('Offline mode is unavailable:', e));
  });

  // The new worker took control (after SKIP_WAITING): load its files.
  // On the first visit the worker also takes control, but the page already runs those files: reloading there would
  // throw away the picture the user just chose.
  let controlled = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    if (reloading || !navigator.serviceWorker.controller) return;
    reloading = true;
    location.reload();
  });
}
