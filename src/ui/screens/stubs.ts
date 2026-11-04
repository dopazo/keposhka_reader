import { brutalButton, header } from '../components';
import { el } from '../dom';
import { navigate, type Screen } from '../router';
import { getResult } from '../state';

/** Placeholder for step 3: draws the raw boxes on the working image so the detection flow can be checked end to end. */
export const translationScreen: Screen = (root) => {
  const result = getResult();
  if (!result) {
    navigate('home');
    return;
  }
  const { image, detections } = result;
  const canvas = el('canvas', { class: 'result-canvas', role: 'img', 'aria-label': `Image with ${detections.length} detected characters` });
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(image, 0, 0);
  ctx.lineWidth = Math.max(2, image.width / 600);
  ctx.strokeStyle = '#9ccb64';
  for (const d of detections) {
    const [x1, y1, x2, y2] = d.box;
    // Boxes are normalized to the working image (see `Detection.box`).
    ctx.strokeRect(x1 * image.width, y1 * image.height, (x2 - x1) * image.width, (y2 - y1) * image.height);
  }
  root.append(
    el(
      'div',
      { class: 'screen' },
      header({ title: 'Translation', subtitle: 'Placeholder: overlay comes in the next step', onBack: () => navigate('prepare') }),
      el('div', { class: 'preview' }, canvas),
      el(
        'div',
        { class: 'controls' },
        el('p', { class: 'hint' }, `${detections.length} characters · ${result.ms.toFixed(0)} ms · ${result.accelerator} · rotation ${result.angleDegrees}°`),
        brutalButton({ text: 'Home', secondary: true, onClick: () => navigate('home') }),
      ),
    ),
  );
};
