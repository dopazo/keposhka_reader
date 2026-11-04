import { el } from './dom';

let host: HTMLElement | null = null;

/**
 * Shows a notice for a few seconds; the container is a live region so screen readers announce it. With `action` it
 * also shows a button (e.g. UNDO).
 */
export function showToast(message: string, opts: { ms?: number; action?: { label: string; run: () => void } } = {}): () => void {
  if (!host) {
    host = el('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  const toast = el('div', { class: 'toast' }, message);
  const dismiss = () => toast.remove();
  if (opts.action) {
    const { label, run } = opts.action;
    const b = el('button', { type: 'button', class: 'toast-action' }, label);
    b.addEventListener('click', () => {
      dismiss();
      run();
    });
    toast.append(b);
  }
  host.replaceChildren(toast);
  setTimeout(dismiss, opts.ms ?? 5000);
  return dismiss;
}
