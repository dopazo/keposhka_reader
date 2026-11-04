import { brutalButton, header } from '../components';
import { el } from '../dom';
import { navigate, type Screen } from '../router';
import { getCurrentImage } from '../state';

/** Placeholder for step 2 (prepare + detect): shows the picked image so the Home flow can be checked end to end. */
export const prepareScreen: Screen = (root) => {
  const image = getCurrentImage();
  if (!image) {
    navigate('home');
    return;
  }
  const url = URL.createObjectURL(image.blob);
  const preview = el('img', { src: url, alt: 'Selected image', style: 'max-width:min(90vw,480px);max-height:50vh;border:4px solid #000' });
  root.append(
    header(),
    el(
      'main',
      { class: 'stub' },
      preview,
      el('p', { class: 'hint' }, `${image.name} · ${image.source} · ${Math.round(image.blob.size / 1024)} KB`),
      brutalButton({ text: 'Back', secondary: true, onClick: () => navigate('home') }),
    ),
  );
  return () => URL.revokeObjectURL(url);
};

/** Placeholder for step 3. */
export const translationScreen: Screen = (root) => {
  root.append(
    header(),
    el('main', { class: 'stub' }, el('p', { class: 'hint' }, 'Translation view: coming soon'), brutalButton({ text: 'Back', secondary: true, onClick: () => navigate('home') })),
  );
};
