import { normalizeAngle } from '../../core/preparation';
import { brutalButton, header, iconButton } from '../components';
import { describeError, ensureDetectorReady, preloadDetector, runDetection } from '../detectorService';
import { el, icons } from '../dom';
import { navigate, type Screen } from '../router';
import { getCurrentImage, setResult } from '../state';

/** Manual rotation before detecting. The preview rotates the `<img>` with CSS; pixels are rotated once, in the worker. */
export const prepareScreen: Screen = (root) => {
  const image = getCurrentImage();
  if (!image) {
    navigate('home');
    return;
  }
  preloadDetector(); // the model loads while the user straightens the image

  let angle = 0;
  let alive = true;
  const url = URL.createObjectURL(image.blob);

  const img = el('img', { src: url, alt: 'Selected image, shown with the chosen rotation' });
  img.addEventListener('error', () => showError({ title: 'Could not read this image', detail: 'The browser cannot display it.' }, false));
  const preview = el('div', { class: 'preview' }, img, el('div', { class: 'grid', 'aria-hidden': 'true' }));

  const value = el('span', { class: 'value', 'aria-live': 'polite' });
  const slider = el('input', { type: 'range', min: '-180', max: '180', step: '0.25', value: '0', 'aria-label': 'Rotation angle in degrees' });
  const setAngle = (a: number) => {
    angle = normalizeAngle(a);
    slider.value = String(angle);
    img.style.transform = `rotate(${angle}deg)`;
    value.textContent = `${angle > 0 ? '+' : ''}${angle.toFixed(1)}°`;
  };
  slider.addEventListener('input', () => setAngle(Number(slider.value)));
  setAngle(0);

  const controls = el('div', { class: 'controls' });
  const showControls = () => {
    controls.replaceChildren(
      el(
        'div',
        { class: 'row' },
        el('span', { class: 'label' }, 'ANGLE'),
        value,
        el('span', { class: 'spacer' }),
        iconButton({ icon: icons.rotateLeft, label: 'Rotate 90° counterclockwise', secondary: true, onClick: () => setAngle(angle - 90) }),
        iconButton({ icon: icons.reset, label: 'Reset rotation', secondary: true, onClick: () => setAngle(0) }),
        iconButton({ icon: icons.rotateLeft, flip: true, label: 'Rotate 90° clockwise', secondary: true, onClick: () => setAngle(angle + 90) }),
      ),
      slider,
      brutalButton({ text: 'Detect', icon: icons.scan, onClick: () => void detect() }),
    );
  };

  function showBusy(title: string, detail: string): void {
    controls.replaceChildren(
      el(
        'div',
        { class: 'status', role: 'status' },
        el('div', { class: 'title' }, title),
        el('div', { class: 'bar', 'aria-hidden': 'true' }),
        el('div', { class: 'detail' }, detail),
      ),
    );
  }

  function showError(err: { title: string; detail: string }, canRetry = true): void {
    controls.replaceChildren(
      el(
        'div',
        { class: 'status error', role: 'alert' },
        el('div', { class: 'title' }, err.title),
        el('div', { class: 'detail' }, err.detail),
        el(
          'div',
          { class: 'row-btns' },
          canRetry ? brutalButton({ text: 'Retry', onClick: () => void detect() }) : null,
          brutalButton({ text: canRetry ? 'Change angle' : 'Back', secondary: true, onClick: canRetry ? showControls : () => navigate('home') }),
        ),
      ),
    );
  }

  async function detect(): Promise<void> {
    const run = angle;
    showBusy('Loading model', 'First time only: about 18 MB, then it works offline');
    try {
      await ensureDetectorReady();
      if (!alive) return;
      showBusy('Reading', 'The first run compiles the GPU shaders and can take a few seconds');
      const r = await runDetection(image!.blob, run);
      if (!alive) return;
      setResult({ detections: r.detections, image: await createImageBitmap(r.image), timing: { ms: r.ms, accelerator: r.accelerator, angleDegrees: run }, historyId: null });
      navigate('translation');
    } catch (e) {
      if (alive) showError(describeError(e));
    }
  }

  showControls();
  root.append(
    el(
      'div',
      { class: 'screen' },
      header({ title: 'Prepare', subtitle: 'Straighten the text before detecting', onBack: () => navigate('home') }),
      preview,
      controls,
    ),
  );

  return () => {
    alive = false;
    URL.revokeObjectURL(url);
  };
};
