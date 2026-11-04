import { allLabelsOrdered, keposhkaChar, spokenLabel } from '../core/labels';
import { el, icon } from './dom';

export function header(): HTMLElement {
  return el(
    'header',
    { class: 'app-header' },
    el('div', { class: 'mark', 'aria-hidden': 'true' }, 'K'),
    el('h1', {}, 'Keposhka Reader'),
  );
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
