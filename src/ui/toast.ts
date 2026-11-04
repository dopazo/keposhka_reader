import { el } from './dom';

let host: HTMLElement | null = null;

/** Shows an error/notice for a few seconds; the container is a live region so screen readers announce it. */
export function showToast(message: string, ms = 5000): void {
  if (!host) {
    host = el('div', { id: 'toasts', role: 'alert', 'aria-live': 'assertive' });
    document.body.append(host);
  }
  const toast = el('div', { class: 'toast' }, message);
  host.replaceChildren(toast);
  setTimeout(() => toast.remove(), ms);
}
