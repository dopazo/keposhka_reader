import { allLabelsOrdered, keposhkaChar, spokenLabel } from '../core/labels';
import { el, icon, icons } from './dom';

export function header(opts: { title?: string; subtitle?: string; onBack?: () => void; extra?: HTMLElement } = {}): HTMLElement {
  const h = el('header', { class: 'app-header' });
  if (opts.onBack) h.append(iconButton({ icon: icons.back, label: 'Back', secondary: true, onClick: opts.onBack }));
  else h.append(el('div', { class: 'mark', 'aria-hidden': 'true' }, 'K'));
  h.append(
    el(
      'div',
      { class: 'titles' },
      el('h1', {}, opts.title ?? 'Keposhka Reader'),
      opts.subtitle ? el('p', {}, opts.subtitle) : null,
    ),
  );
  if (opts.extra) h.append(opts.extra);
  return h;
}

/** Square icon-only button; `label` is its accessible name. */
export function iconButton(opts: { icon: string; label: string; flip?: boolean; secondary?: boolean; onClick: () => void }): HTMLButtonElement {
  const b = el('button', { type: 'button', class: `btn icon${opts.secondary ? ' secondary' : ''}`, 'aria-label': opts.label, title: opts.label });
  b.append(icon(opts.icon, opts.flip));
  b.addEventListener('click', opts.onClick);
  return b;
}

export function brutalButton(opts: { text: string; icon?: string; secondary?: boolean; className?: string; onClick: () => void }): HTMLButtonElement {
  const classes = ['btn', opts.secondary ? 'secondary' : '', opts.className ?? ''].filter(Boolean).join(' ');
  const b = el('button', { type: 'button', class: classes });
  if (opts.icon) b.append(icon(opts.icon));
  b.append(opts.text);
  b.addEventListener('click', opts.onClick);
  return b;
}

/**
 * Strip/grid of the 70 characters. Read-only by default; with `onSelect` each cell is a button (the correction picker)
 * that is enabled only while a character is selected (see `updateReference`).
 */
export function referenceList(opts: { onSelect?: (label: string) => void } = {}): HTMLUListElement {
  const list = el('ul', { class: 'reference', 'aria-label': 'Keposhka character reference' });
  let group = '';
  for (const label of allLabelsOrdered) {
    const next = /^\d/.test(label) ? 'Numbers' : label[0] === label[0]!.toLowerCase() ? 'Lowercase' : 'Uppercase';
    if (next !== group) list.append(el('li', { class: 'ref-group' }, (group = next)));
    const content = [
      el('span', { class: 'latin', 'aria-hidden': 'true' }, label),
      el('span', { class: 'glyph', 'aria-hidden': 'true' }, keposhkaChar(label)),
    ];
    if (opts.onSelect) {
      const onSelect = opts.onSelect;
      const b = el('button', { type: 'button', class: 'ref-cell', 'data-label': label, 'aria-label': `Change to ${spokenLabel(label)}`, disabled: '' }, ...content);
      b.addEventListener('click', () => onSelect(label));
      list.append(el('li', {}, b));
    } else {
      list.append(el('li', { class: 'ref-cell', 'aria-label': spokenLabel(label) }, ...content));
    }
  }
  return list;
}

/** Enables the picker while a character is selected and marks (and scrolls to) the current label. */
export function updateReference(list: HTMLElement, selected: string | null): void {
  list.classList.toggle('editing', selected !== null);
  for (const b of list.querySelectorAll<HTMLButtonElement>('button.ref-cell')) {
    const on = b.dataset.label === selected;
    b.disabled = selected === null;
    b.classList.toggle('selected', on);
    b.setAttribute('aria-pressed', String(on));
    if (on) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}
