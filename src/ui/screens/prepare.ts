import { dragCrop, fullCrop, isFullCrop, type CropHandle, type CropRect } from '../../core/crop';
import { normalizeAngle, rotatedExtent } from '../../core/preparation';
import { brutalButton, header, iconButton } from '../components';
import { describeError, ensureDetectorReady, preloadDetector, runDetection } from '../detectorService';
import { el, icons } from '../dom';
import { navigate, type Screen } from '../router';
import { getCurrentImage, setResult, type TranslationResult } from '../state';

const handles: CropHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const keyStep = 0.01; // arrow keys move/resize the crop by 1% of the canvas

/** The latest detection, so that going back and pressing Detect again does not create a second RECENT entry. */
let last: { blob: Blob; angle: number; crop: CropRect; result: TranslationResult } | null = null;
const sameCrop = (a: CropRect, b: CropRect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Manual rotation and crop before detecting. The stage is the canvas the detector will receive (the rotated image's
 * bounding box, with the empty corners gray); the preview rotates the `<img>` with CSS and the crop is a rectangle over
 * it. Pixels are rotated and cut once, in the worker, at full resolution.
 */
export const prepareScreen: Screen = (root) => {
  const image = getCurrentImage();
  if (!image) {
    navigate('home');
    return;
  }
  preloadDetector(); // the model loads while the user straightens and crops the image

  // Coming back from the translation of this same picture: keep the angle and crop that were used.
  const previous = last?.blob === image.blob ? last : null;
  let angle = 0;
  let crop: CropRect = fullCrop;
  let alive = true;
  let natural: { w: number; h: number } | null = null;
  const url = URL.createObjectURL(image.blob);

  const img = el('img', { src: url, alt: 'Selected image, shown with the chosen rotation' });
  img.addEventListener('load', () => {
    natural = { w: img.naturalWidth, h: img.naturalHeight };
    layout();
  });
  img.addEventListener('error', () => showError({ title: 'Could not read this image', detail: 'The browser cannot display it.' }, false));

  const cropBox = el('div', {
    class: 'crop',
    tabindex: '0',
    role: 'group',
    'aria-label': 'Crop area. Arrow keys move it, Shift plus arrow keys resize it.',
  });
  for (const h of handles) cropBox.append(el('div', { class: `crop-handle ${h}`, 'data-handle': h, 'aria-hidden': 'true' }));
  const stage = el('div', { class: 'prep-stage' }, img, cropBox);
  const preview = el('div', { class: 'preview' }, stage, el('div', { class: 'grid', 'aria-hidden': 'true' }));

  // ---- Layout: the stage has the aspect of the rotated canvas and fits the preview area ----

  function layout(): void {
    if (!natural) return;
    const [rw, rh] = rotatedExtent(natural.w, natural.h, angle);
    const pad = 32; // matches the preview's padding
    const k = Math.min((preview.clientWidth - pad) / rw, (preview.clientHeight - pad) / rh);
    if (!(k > 0)) return;
    stage.style.width = `${rw * k}px`;
    stage.style.height = `${rh * k}px`;
    img.style.width = `${natural.w * k}px`;
    img.style.height = `${natural.h * k}px`;
    img.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
  }
  const resizeObserver = new ResizeObserver(layout);
  resizeObserver.observe(preview);

  // ---- Crop ----

  const cropReset = iconButton({ icon: icons.crop, label: 'Reset crop', secondary: true, onClick: () => setCrop(fullCrop) });
  function setCrop(c: CropRect): void {
    crop = c;
    Object.assign(cropBox.style, { left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` });
    cropReset.disabled = isFullCrop(c);
  }

  let drag: { handle: CropHandle; x: number; y: number; start: CropRect } | null = null;
  cropBox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const handle = ((e.target as HTMLElement).closest('[data-handle]') as HTMLElement | null)?.dataset.handle as CropHandle | undefined;
    drag = { handle: handle ?? 'move', x: e.clientX, y: e.clientY, start: crop };
    cropBox.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  cropBox.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = stage.getBoundingClientRect();
    setCrop(dragCrop(drag.start, drag.handle, (e.clientX - drag.x) / r.width, (e.clientY - drag.y) / r.height));
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) cropBox.addEventListener(t, () => (drag = null));
  cropBox.addEventListener('keydown', (e) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    setCrop(dragCrop(crop, e.shiftKey ? 'se' : 'move', d[0] * keyStep, d[1] * keyStep));
  });

  // ---- Rotation ----

  const value = el('span', { class: 'value', 'aria-live': 'polite' });
  const slider = el('input', { type: 'range', min: '-180', max: '180', step: '0.25', value: '0', 'aria-label': 'Rotation angle in degrees' });
  const setAngle = (a: number) => {
    const next = normalizeAngle(a);
    if (next !== angle) setCrop(fullCrop); // the canvas changes shape: a crop of the old one would point somewhere else
    angle = next;
    slider.value = String(angle);
    value.textContent = `${angle > 0 ? '+' : ''}${angle.toFixed(1)}°`;
    layout();
  };
  slider.addEventListener('input', () => setAngle(Number(slider.value)));
  setAngle(previous?.angle ?? 0);
  setCrop(previous?.crop ?? fullCrop);

  // ---- Controls and detection ----

  const controls = el('div', { class: 'controls' });
  const resetRotation = el('button', { type: 'button', class: 'btn icon secondary', 'aria-label': '0°: reset rotation', title: 'Reset rotation' }, '0°');
  resetRotation.addEventListener('click', () => setAngle(0));
  const showControls = () => {
    controls.replaceChildren(
      el(
        'div',
        { class: 'row' },
        el('span', { class: 'label' }, 'ANGLE'),
        value,
        el('span', { class: 'spacer' }),
        cropReset,
        iconButton({ icon: icons.rotateLeft, label: 'Rotate 90° counterclockwise', secondary: true, onClick: () => setAngle(angle - 90) }),
        resetRotation,
        iconButton({ icon: icons.rotateLeft, flip: true, label: 'Rotate 90° clockwise', secondary: true, onClick: () => setAngle(angle + 90) }),
      ),
      slider,
      el('p', { class: 'hint' }, 'Rotate first, then drag the edges to keep only the part with Keposhka text'),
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
          brutalButton({ text: canRetry ? 'Change angle or crop' : 'Back', secondary: true, onClick: canRetry ? showControls : () => navigate('home') }),
        ),
      ),
    );
  }

  async function detect(): Promise<void> {
    const run = angle;
    const area = isFullCrop(crop) ? null : { ...crop };
    // Same picture, angle and crop: show that translation again, with its corrections, instead of saving a second one.
    if (last && last.blob === image!.blob && last.angle === run && sameCrop(last.crop, crop)) {
      setResult(last.result);
      navigate('translation');
      return;
    }
    showBusy('Loading model', 'First time only: about 18 MB, then it works offline');
    try {
      await ensureDetectorReady();
      if (!alive) return;
      showBusy('Reading', 'The first run compiles the GPU shaders and can take a few seconds');
      const r = await runDetection(image!.blob, run, area);
      if (!alive) return;
      const result: TranslationResult = {
        detections: r.detections,
        image: await createImageBitmap(r.image),
        timing: { ms: r.ms, accelerator: r.accelerator, angleDegrees: run },
        historyId: null,
      };
      last = { blob: image!.blob, angle: run, crop: area ?? fullCrop, result };
      setResult(result);
      navigate('translation');
    } catch (e) {
      if (alive) showError(describeError(e));
    }
  }

  showControls();
  root.append(
    el(
      'div',
      { class: 'screen prepare' },
      header({ title: 'Prepare', subtitle: 'Straighten and crop before detecting', onBack: () => navigate('home') }),
      preview,
      controls,
    ),
  );

  return () => {
    alive = false;
    resizeObserver.disconnect();
    URL.revokeObjectURL(url);
  };
};
