import { allLabelsOrdered, keposhkaChar, spokenLabel } from '../core/labels';
import { el, icon, icons } from './dom';

export function header(opts: { title?: string; subtitle?: string; onBack?: () => void } = {}): HTMLElement {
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

/** Read-only strip/grid of the 70 characters (the correction picker in step 3 will reuse the cells). */
export function referenceList(): HTMLUListElement {
  const list = el('ul', { class: 'reference', 'aria-label': 'Keposhka character reference' });
  for (const label of allLabelsOrdered) {
    list.append(
      el(
        'li',
        { class: 'ref-cell', 'aria-label': spokenLabel(label) },
        el('span', { class: 'latin', 'aria-hidden': 'true' }, label),
        el('span', { class: 'glyph', 'aria-hidden': 'true' }, keposhkaChar(label)),
      ),
    );
  }
  return list;
}
