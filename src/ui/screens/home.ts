import { brutalButton, header, referenceList } from '../components';
import { el, icon, icons } from '../dom';
import { bindGlobalImageInput, createFilePicker, pasteFromClipboardApi, type ImageHandler } from '../input';
import { navigate, type Screen } from '../router';
import { setCurrentImage } from '../state';

export const homeScreen: Screen = (root) => {
  const onImage: ImageHandler = (file, source) => {
    setCurrentImage({ blob: file, source, name: file.name });
    navigate('prepare');
  };

  const filePicker = createFilePicker(onImage, false);
  const cameraPicker = createFilePicker(onImage, true);

  const actions = el(
    'div',
    { class: 'actions' },
    brutalButton({ text: 'Take photo', icon: icons.camera, className: 'touch-only', onClick: cameraPicker.open }),
    brutalButton({ text: 'Open image', icon: icons.folder, secondary: true, onClick: filePicker.open }),
    brutalButton({
      text: 'Paste image',
      icon: icons.paste,
      secondary: true,
      className: 'desktop-only',
      onClick: () => void pasteFromClipboardApi(onImage),
    }),
    el('p', { class: 'hint desktop-only' }, 'Or drop an image onto the page · Ctrl+V pastes'),
  );

  const logo = el(
    'div',
    { class: 'logo' },
    el('div', { class: 'title', 'aria-hidden': 'true' }, 'Keposhka'),
    el('div', { class: 'subtitle' }, 'Translation system'),
    el('div', { class: 'rule' }),
  );

  const recents = el(
    'section',
    { 'aria-labelledby': 'recents-title' },
    el('h2', { class: 'section-title', id: 'recents-title' }, 'Recent'),
    el('div', { class: 'recents-empty' }, 'No recent translations'),
  );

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
    el('footer', { class: 'site-footer' }, 'Unofficial fan project · Images never leave your device'),
    filePicker.element,
    cameraPicker.element,
    overlay,
  );

  return bindGlobalImageInput(onImage, overlay);
};
