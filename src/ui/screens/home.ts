import { buildId, supportUrl } from '../../config';
import { brutalButton, header, referenceList } from '../components';
import { preloadDetector } from '../detectorService';
import { el, icon, icons } from '../dom';
import { bindGlobalImageInput, createFilePicker, pasteFromClipboardApi, type ImageHandler } from '../input';
import { navigate, type Screen } from '../router';
import { shortDate } from '../../core/history';
import { whenHistorySettled } from '../historySession';
import { listHistory, loadHistory, type HistoryItem } from '../historyStore';
import { setCurrentImage, setResult } from '../state';
import { showToast } from '../toast';

export const homeScreen: Screen = (root) => {
  const onImage: ImageHandler = (file, source) => {
    setCurrentImage({ blob: file, source, name: file.name });
    navigate('prepare');
  };

  const filePicker = createFilePicker(onImage, false);
  const cameraPicker = createFilePicker(onImage, true);

  // Choosing a picture is a strong sign it will be read: the model starts downloading now, not on the next screen.
  const choose = (open: () => void) => {
    preloadDetector();
    open();
  };

  const actions = el(
    'div',
    { class: 'actions' },
    brutalButton({ text: 'Take photo', icon: icons.camera, className: 'touch-only', onClick: () => choose(cameraPicker.open) }),
    brutalButton({ text: 'Open image', icon: icons.folder, secondary: true, onClick: () => choose(filePicker.open) }),
    brutalButton({
      text: 'Paste image',
      icon: icons.paste,
      secondary: true,
      className: 'desktop-only',
      onClick: () => choose(() => void pasteFromClipboardApi(onImage)),
    }),
    el('p', { class: 'hint desktop-only' }, 'Or drop an image onto the page · Ctrl+V pastes'),
  );

  const logo = el(
    'div',
    { class: 'logo' },
    el('div', { class: 'title', 'aria-hidden': 'true' }, 'Keposhka'),
    el('div', { class: 'subtitle' }, 'Translation system'),
    el('p', { class: 'tagline' }, 'Turns pictures of Keposhka writing into readable text, right on your device.'),
    el('div', { class: 'rule' }),
  );

  const recents = el(
    'section',
    { 'aria-labelledby': 'recents-title' },
    el('h2', { class: 'section-title', id: 'recents-title' }, 'Recent'),
    el('div', { class: 'recents-empty' }, 'No recent translations'),
  );
  const urls: string[] = [];
  let alive = true;
  let opening = false;

  /** Reopening skips detection: the saved working image and detections (with the corrections) are used as they are. */
  async function openRecent(id: string): Promise<void> {
    if (opening) return;
    opening = true;
    try {
      const saved = await loadHistory(id);
      if (!saved) throw new Error('missing or damaged');
      const image = await createImageBitmap(saved.image);
      setResult({ detections: saved.detections, image, timing: null, historyId: id });
      navigate('translation');
    } catch (e) {
      console.warn('Could not open the saved translation:', e);
      showToast('This saved translation is damaged or was deleted');
    } finally {
      opening = false;
    }
  }

  function renderRecents(items: HistoryItem[]): void {
    if (!alive || items.length === 0) return;
    const grid = el('div', { class: 'recents-grid' });
    for (const item of items) {
      const url = URL.createObjectURL(item.thumb);
      urls.push(url);
      const date = shortDate(new Date(item.updatedAt));
      const tile = el(
        'button',
        { type: 'button', class: 'recent-tile', 'aria-label': `Open translation from ${date}` },
        el('img', { src: url, alt: '', width: '104', height: '104' }),
        el('span', { 'aria-hidden': 'true' }, date),
      );
      tile.addEventListener('click', () => void openRecent(item.id));
      grid.append(tile);
    }
    recents.querySelector('.recents-empty')?.replaceWith(grid);
  }
  whenHistorySettled().then(listHistory).then(renderRecents, (e) => console.warn('RECENT is unavailable:', e));

  // Narrow screens can fold the reference away; from 840px it is always visible (CSS hides the toggle).
  const reference = referenceList();
  const toggle = el('button', { type: 'button', class: 'ref-toggle', 'aria-expanded': 'true' });
  const syncToggle = () => {
    const open = !reference.hidden;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.replaceChildren(icon(open ? icons.expand : icons.collapse), open ? 'Hide reference' : 'Show reference');
  };
  toggle.addEventListener('click', () => {
    reference.hidden = !reference.hidden;
    syncToggle();
  });
  syncToggle();

  const overlay = el('div', { class: 'drop-overlay', 'aria-hidden': 'true' }, el('span', {}, 'Drop the image'));

  root.append(
    header(),
    el(
      'main',
      { class: 'home' },
      el(
        'div',
        { class: 'home-main' },
        el('div', { class: 'panel panel-actions' }, logo, actions),
        el('div', { class: 'panel panel-side' }, recents, toggle, reference),
      ),
    ),
    el(
      'footer',
      { class: 'site-footer' },
      el('span', {}, 'Unofficial fan project · Images never leave your device · Works offline after the first read'),
      el('span', {}, `Version ${buildId}`),
      supportUrl
        ? el('a', { href: supportUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Support this project')
        : null,
    ),
    filePicker.element,
    cameraPicker.element,
    overlay,
  );

  const unbind = bindGlobalImageInput(onImage, overlay, preloadDetector);
  return () => {
    alive = false;
    unbind();
    urls.forEach(URL.revokeObjectURL);
  };
};
