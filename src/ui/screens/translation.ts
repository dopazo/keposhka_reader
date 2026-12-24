import {
  canRedo,
  canUndo,
  initialEdit,
  reclassify,
  redoLast,
  select,
  undoLast,
  type EditState,
} from '../../core/editState';
import { groupDetections } from '../../core/grouping';
import { fileStamp } from '../../core/history';
import { characterLabel, moveInOrder } from '../../core/accessibility';
import { classLabels, spokenLabel } from '../../core/labels';
import { absoluteBox, hitTestDetection, readingOrder } from '../../core/overlay';
import { qualitySummary, transcribe } from '../../core/transcription';
import { labelOf } from '../../core/types';
import { clampView, zoomAt, type Geometry, type View } from '../../core/zoom';
import { brutalButton, header, iconButton, referenceList, updateReference } from '../components';
import { el, icon, icons } from '../dom';
import { downloadBlob, renderPng } from '../exportImage';
import { HistorySession } from '../historySession';
import { blurImage, buildScene, loadOverlayFonts, paintScene, type OverlayScene } from '../render';
import { navigate, type Screen } from '../router';
import { getCurrentImage, getResult } from '../state';
import { showToast } from '../toast';

const stampMs = 2200;
const tapSlop = 6; // px of movement that turns a tap into a drag
const twoPanelWidth = 840;

const sourceCaption = { file: 'From file', drop: 'From file', clipboard: 'From clipboard', camera: 'From camera' } as const;

export const translationScreen: Screen = (root) => {
  const result = getResult();
  if (!result) {
    navigate('home');
    return;
  }
  const { image: bitmap } = result;
  const imgW = bitmap.width;
  const imgH = bitmap.height;

  if (result.detections.length === 0) return renderEmpty(root);

  const lines = groupDetections(result.detections, imgW, imgH);
  let edit: EditState = initialEdit(result.detections);
  let scene: OverlayScene | null = null;
  let blurred: HTMLCanvasElement | null = null;
  let blurMs: number | null = null;
  let alive = true;
  let holdButton = false;
  let holdSpace = false;
  let showRef = true;
  let dismissEditToast: (() => void) | null = null;
  let copiedTimer: number | undefined;
  let stampTimer: number | undefined;
  let wasApproved = false;

  // ---- Image area: base canvas + overlay canvas + selection, inside a zoomable stage ----

  const base = el('canvas', { 'aria-hidden': 'true' });
  const overlay = el('canvas', { 'aria-hidden': 'true' });
  const selection = el('div', { class: 'selection', hidden: '', 'aria-hidden': 'true' });
  // The overlay is a canvas, so screen readers get one real element per character, in reading order. Only one is in
  // the tab order (roving tabindex; arrows move through the text), otherwise the picker would be 300 tabs away.
  // Pointer events are off: taps go through the canvas gestures, keyboard and assistive tech use `click`.
  const order = readingOrder(lines, result.detections.length);
  const charButtons = new Map<number, HTMLButtonElement>();
  const charLayer = el('div', { class: 'chars', role: 'group', 'aria-label': `${order.length} characters in reading order. Press Enter on one to correct it.` });
  let activeChar = order[0] ?? 0;
  for (const i of order) {
    const [l, t, r, b] = result.detections[i]!.box;
    const btn = el('button', { type: 'button', class: 'char', tabindex: '-1' });
    btn.style.cssText = `left:${l * 100}%;top:${t * 100}%;width:${(r - l) * 100}%;height:${(b - t) * 100}%`;
    btn.addEventListener('click', () => {
      activeChar = i;
      apply(select(edit, i));
    });
    btn.addEventListener('focus', () => {
      activeChar = i;
      syncChars();
      revealChar(i);
    });
    charButtons.set(i, btn);
    charLayer.append(btn);
  }
  charLayer.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const target = step !== undefined ? moveInOrder(order, activeChar, step) : e.key === 'Home' ? order[0] : e.key === 'End' ? order[order.length - 1] : undefined;
    if (target === undefined) return;
    e.preventDefault();
    charButtons.get(target)?.focus();
  });
  const stage = el('div', { class: 'stage' }, base, overlay, selection, charLayer);
  const viewer = el('div', { class: 'viewer' }, stage);
  for (const c of [base, overlay]) {
    c.width = imgW;
    c.height = imgH;
  }
  base.getContext('2d')!.drawImage(bitmap, 0, 0);

  let view: View = { scale: 1, tx: 0, ty: 0 };
  let geo: Geometry = { stageW: 1, stageH: 1, viewW: 1, viewH: 1, ox: 0, oy: 0 };

  const applyView = () => {
    stage.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`;
  };
  const layout = () => {
    const viewW = viewer.clientWidth;
    const viewH = viewer.clientHeight;
    if (!viewW || !viewH) return;
    const fit = Math.min(viewW / imgW, viewH / imgH);
    const stageW = imgW * fit;
    const stageH = imgH * fit;
    geo = { stageW, stageH, viewW, viewH, ox: (viewW - stageW) / 2, oy: (viewH - stageH) / 2 };
    stage.style.cssText = `left:${geo.ox}px;top:${geo.oy}px;width:${stageW}px;height:${stageH}px`;
    view = clampView(view, geo);
    applyView();
    updateSelection();
  };
  const resizeObserver = new ResizeObserver(layout);
  resizeObserver.observe(viewer);

  const setView = (v: View) => {
    view = clampView(v, geo);
    applyView();
  };
  const zoomBy = (factor: number) => setView(zoomAt(view, factor, geo.viewW / 2, geo.viewH / 2, geo));

  // Pointer gestures: drag pans, two fingers pinch, a short press is a tap that selects a character.
  const pointers = new Map<number, { x: number; y: number }>();
  let tapStart: { x: number; y: number } | null = null;
  let dragged = false;
  const pinchState = () => {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const local = (clientX: number, clientY: number) => {
    const r = viewer.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  viewer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    viewer.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      tapStart = { x: e.clientX, y: e.clientY };
      dragged = false;
    } else {
      dragged = true; // a second finger never produces a tap
    }
  });
  viewer.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    if (pointers.size === 1) {
      if (!dragged && tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > tapSlop) dragged = true;
      if (dragged) setView({ ...view, tx: view.tx + e.clientX - prev.x, ty: view.ty + e.clientY - prev.y });
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    } else if (pointers.size === 2) {
      const before = pinchState();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = pinchState();
      if (before.dist > 0) {
        const c = local(after.mx, after.my);
        const zoomed = zoomAt(view, after.dist / before.dist, c.x, c.y, geo);
        setView({ ...zoomed, tx: zoomed.tx + after.mx - before.mx, ty: zoomed.ty + after.my - before.my });
      }
    }
  });
  const endPointer = (e: PointerEvent, canTap: boolean) => {
    if (!pointers.delete(e.pointerId)) return;
    if (canTap && !dragged && pointers.size === 0) onTap(e.clientX, e.clientY);
    if (pointers.size === 0) tapStart = null;
  };
  viewer.addEventListener('pointerup', (e) => endPointer(e, true));
  viewer.addEventListener('pointercancel', (e) => endPointer(e, false));
  viewer.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const c = local(e.clientX, e.clientY);
      setView(zoomAt(view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), c.x, c.y, geo));
    },
    { passive: false },
  );

  function onTap(clientX: number, clientY: number): void {
    // The stage's bounding box already includes the zoom transform, so this maps screen -> image pixels at any zoom.
    const r = stage.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * imgW;
    const y = ((clientY - r.top) / r.height) * imgH;
    apply(select(edit, hitTestDetection(edit.detections, imgW, imgH, x, y)));
  }

  // ---- Side panel: quality, transcription, actions, reference ----

  const counter = el('span', { class: 'counter' });
  const chips = (['green', 'yellow', 'red'] as const).map((k) => {
    const n = el('span', { class: 'n' });
    return { k, n, chip: el('span', { class: `chip ${k}` }, el('i', { 'aria-hidden': 'true' }), n) };
  });
  const caption = el('p', { class: 'caption' });
  const lowBanner = el('div', { class: 'low-banner', role: 'status', hidden: '' }, 'Low confidence: check manually');
  const quality = el(
    'div',
    { class: 'quality' },
    el('div', { class: 'quality-row' }, counter, ...chips.map((c) => c.chip)),
    caption,
    lowBanner,
  );

  const transcriptionText = el('div', { class: 'transcription', tabindex: '0', 'aria-label': 'Transcription' });
  const copyBtn = iconButton({ icon: icons.copy, label: 'Copy transcription', secondary: true, onClick: () => void copy() });
  const transcriptionBox = el('div', { class: 'transcription-box' }, transcriptionText, copyBtn);

  const undoBtn = iconButton({ icon: icons.undo, label: 'Undo (Ctrl+Z)', secondary: true, onClick: () => doUndo() });
  undoBtn.setAttribute('aria-keyshortcuts', 'Control+Z');
  const redoBtn = iconButton({ icon: icons.undo, flip: true, label: 'Redo (Ctrl+Y)', secondary: true, onClick: () => doRedo() });
  redoBtn.setAttribute('aria-keyshortcuts', 'Control+Y');
  const hint = el('p', { class: 'action-hint' });
  const verifyBtn = el('button', { type: 'button', class: 'btn verify', title: 'Hold to see the picture without the translation' });
  verifyBtn.append(icon(icons.compare), 'Hold: original');
  const actions = el('div', { class: 'actions-bar' }, undoBtn, redoBtn, verifyBtn);

  const reference = referenceList({ onSelect: (label) => onPick(label) });
  const pickerHead = el(
    'div',
    { class: 'picker-head' },
    el('span', {}, 'Choose the right letter'),
    brutalButton({ text: 'Done', secondary: true, onClick: () => apply(select(edit, null)) }),
  );
  const side = el('div', { class: 'side' }, quality, transcriptionBox, hint, actions, pickerHead, reference);

  const stampHost = el('div', { class: 'stamp-host', 'aria-hidden': 'true' });
  const badge = el('div', { class: 'original-badge', hidden: '' }, 'Original');
  const live = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const zoomCtl = el(
    'div',
    { class: 'zoom-ctl' },
    textButton('+', 'Zoom in', () => zoomBy(1.5)),
    textButton('−', 'Zoom out', () => zoomBy(1 / 1.5)),
    textButton('1×', 'Reset zoom', () => setView({ scale: 1, tx: 0, ty: 0 })),
  );
  const imageArea = el('div', { class: 'image-area' }, viewer, zoomCtl, stampHost, badge, live);

  const refToggle = iconButton({ icon: icons.expand, label: 'Hide reference', secondary: true, onClick: () => {
    showRef = !showRef;
    syncReference();
  } });

  const screen = el(
      'div',
      { class: 'screen translation' },
      header({
        title: 'Translation',
        subtitle: result.timing ? sourceCaption[getCurrentImage()?.source ?? 'file'] : 'Saved translation',
        onBack: () => navigate(result.timing ? 'prepare' : 'home'),
        extra: refToggle,
      }),
      el('div', { class: 'tr-body' }, imageArea, side),
  );
  root.append(screen);

  // ---- History (RECENT) and export ----

  /** The translation (image + overlay) at 256 px on its long side, drawn now while the canvases are alive. */
  function renderThumb(): HTMLCanvasElement {
    const k = Math.min(1, 256 / Math.max(imgW, imgH));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(imgW * k));
    c.height = Math.max(1, Math.round(imgH * k));
    const ctx = c.getContext('2d')!;
    ctx.scale(c.width / imgW, c.height / imgH);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base, 0, 0);
    if (scene) paintScene(ctx, scene, blurred);
    return c;
  }
  const history = new HistorySession(result, base, renderThumb);
  const flushHistory = () => history.flush();
  const onHidden = () => document.hidden && flushHistory(); // a phone may kill the tab in the background

  const saveBtn = iconButton({ icon: icons.download, label: 'Save image', secondary: true, onClick: () => menu.hidden = !menu.hidden });
  saveBtn.setAttribute('aria-haspopup', 'true');
  const menu = el('div', { class: 'menu', role: 'menu', hidden: '' });
  let saving = false;
  async function save(translated: boolean): Promise<void> {
    menu.hidden = true;
    if (saving) return;
    saving = true;
    saveBtn.disabled = true;
    try {
      const png = await renderPng(bitmap, translated ? scene : null, blurred);
      downloadBlob(png, `keposhka_${translated ? 'translation' : 'original'}_${fileStamp(new Date())}.png`);
      showToast(translated ? 'Translation saved' : 'Original saved', { ms: 3000 });
    } catch (e) {
      console.warn('Save failed:', e);
      showToast('Could not save the image');
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  }
  for (const [text, translated] of [['Save translation', true], ['Save original', false]] as const) {
    const item = el('button', { type: 'button', class: 'menu-item', role: 'menuitem' }, text);
    item.addEventListener('click', () => void save(translated));
    menu.append(item);
  }
  actions.insertBefore(el('div', { class: 'menu-anchor' }, saveBtn, menu), verifyBtn);
  const onDocPointer = (e: PointerEvent) => {
    if (!menu.hidden && !(e.target instanceof Node && menu.parentElement!.contains(e.target))) menu.hidden = true;
  };
  document.addEventListener('pointerdown', onDocPointer);

  // ---- Behaviour ----

  function textButton(text: string, label: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', { type: 'button', class: 'btn icon secondary', 'aria-label': label, title: label }, text);
    b.addEventListener('click', onClick);
    return b;
  }

  function syncReference(): void {
    const visible = showRef || edit.selectedIndex !== null; // the picker always shows while editing
    reference.hidden = !visible;
    refToggle.setAttribute('aria-label', showRef ? 'Hide reference' : 'Show reference');
    refToggle.title = refToggle.getAttribute('aria-label')!;
    refToggle.replaceChildren(icon(showRef ? icons.expand : icons.collapse));
    const wide = innerWidth >= twoPanelWidth;
    reference.classList.toggle('in-panel', wide);
  }

  /** Labels and tab stop of the character buttons; focus is kept (buttons are updated in place, never recreated). */
  function syncChars(): void {
    edit.detections.forEach((d, i) => {
      const b = charButtons.get(i)!;
      b.setAttribute('aria-label', characterLabel(d));
      b.setAttribute('aria-pressed', String(i === edit.selectedIndex));
      b.tabIndex = i === activeChar ? 0 : -1;
    });
  }

  /** Focusing a character inside a zoomed image must not scroll the clipped viewer: pan the view instead. */
  function revealChar(i: number): void {
    viewer.scrollLeft = 0;
    viewer.scrollTop = 0;
    const b = absoluteBox(edit.detections[i]!, imgW, imgH);
    const k = geo.stageW / imgW;
    const cx = geo.ox + view.tx + view.scale * ((b.left + b.right) / 2) * k;
    const cy = geo.oy + view.ty + view.scale * ((b.top + b.bottom) / 2) * k;
    const margin = 24;
    if (cx < margin || cx > geo.viewW - margin || cy < margin || cy > geo.viewH - margin) {
      setView({ ...view, tx: view.tx + geo.viewW / 2 - cx, ty: view.ty + geo.viewH / 2 - cy });
    }
  }

  function updateSelection(): void {
    const i = edit.selectedIndex;
    if (i === null) {
      selection.hidden = true;
      return;
    }
    const b = absoluteBox(edit.detections[i]!, imgW, imgH);
    const k = geo.stageW / imgW; // image px -> CSS px of the stage
    const stroke = Math.max(2, Math.min(b.right - b.left, b.bottom - b.top) * 0.08) * k;
    Object.assign(selection.style, {
      left: `${b.left * k - stroke}px`,
      top: `${b.top * k - stroke}px`,
      width: `${(b.right - b.left) * k + 2 * stroke}px`,
      height: `${(b.bottom - b.top) * k + 2 * stroke}px`,
      borderWidth: `${stroke}px`,
    });
    selection.hidden = false;
  }

  function repaintOverlay(): void {
    const ctx = overlay.getContext('2d')!;
    ctx.clearRect(0, 0, imgW, imgH);
    if (scene) paintScene(ctx, scene, blurred);
  }

  function rebuildScene(): void {
    scene = buildScene(edit.detections, lines, imgW, imgH);
    repaintOverlay();
  }

  function updateDerived(): void {
    const q = qualitySummary(edit.detections);
    counter.textContent = `${q.total} characters detected`;
    for (const c of chips) {
      c.n.textContent = String(q[c.k]);
      c.n.setAttribute('aria-label', `${q[c.k]} ${{ green: 'high', yellow: 'medium', red: 'low' }[c.k]} confidence`);
    }
    lowBanner.hidden = !q.isLowQuality;
    transcriptionText.textContent = transcribe(edit.detections, lines);
    const t = result!.timing;
    const blur = `blur ${blurMs === null ? '…' : `${blurMs} ms`}`;
    caption.textContent = t
      ? `Detection ${(t.ms / 1000).toFixed(1)} s · ${t.accelerator} · rotation ${t.angleDegrees}° · ${blur}`
      : `Saved · ${blur}`;
    if (q.isApproved && !wasApproved) stamp();
    wasApproved = q.isApproved;
  }

  function updateControls(): void {
    undoBtn.disabled = !canUndo(edit);
    redoBtn.disabled = !canRedo(edit);
    const press = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
    hint.textContent = edit.selectedIndex === null ? `${press} a character to correct it` : 'Choose the right letter below';
    screen.classList.toggle('editing', edit.selectedIndex !== null);
    const sel = edit.selectedIndex === null ? null : labelOf(edit.detections[edit.selectedIndex]!);
    updateReference(reference, sel);
    syncChars();
    syncReference();
    updateSelection();
  }

  /** Single entry point for every state change; scene, text and persistence only update if detections changed. */
  function apply(next: EditState): void {
    const changed = next.detections !== edit.detections;
    edit = next;
    if (changed) {
      result!.detections = edit.detections.slice(); // keeps the result in sync with the edits
      history.scheduleEdit(edit.detections);
      rebuildScene();
      updateDerived();
    }
    updateControls();
  }

  function onPick(label: string): void {
    const was = edit.selectedIndex;
    apply(reclassify(edit, classLabels.indexOf(label)));
    live.textContent = `Changed to ${spokenLabel(label)}`;
    if (was !== null) charButtons.get(was)?.focus({ preventScroll: true }); // back to the character, ready for the next one
    const edited = edit.detections;
    dismissEditToast?.();
    dismissEditToast = showToast('Character changed', {
      ms: 4000,
      // Only undoes this correction: if the state moved on, undo would revert something else.
      action: { label: 'Undo', run: () => edit.detections === edited && apply(undoLast(edit)) },
    });
  }

  function doUndo(): void {
    if (!canUndo(edit)) return;
    dismissEditToast?.();
    apply(undoLast(edit));
    live.textContent = 'Undone';
  }
  function doRedo(): void {
    if (!canRedo(edit)) return;
    dismissEditToast?.();
    apply(redoLast(edit));
    live.textContent = 'Redone';
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(transcribe(edit.detections, lines));
    } catch {
      showToast('Could not copy the transcription');
      return;
    }
    copyBtn.replaceChildren(icon(icons.check));
    copyBtn.title = 'Transcription copied';
    live.textContent = 'Transcription copied';
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copyBtn.replaceChildren(icon(icons.copy));
      copyBtn.title = 'Copy transcription';
    }, 2000);
  }

  function stamp(): void {
    stampHost.replaceChildren(el('div', { class: 'stamp' }, el('div', { class: 'stamp-inner' }, 'Approved')));
    live.textContent = 'Approved: all characters have high confidence';
    clearTimeout(stampTimer);
    stampTimer = window.setTimeout(() => stampHost.replaceChildren(), stampMs);
  }

  // Hold to verify: hide the overlay (its canvas keeps its pixels) while the button or space is held.
  function syncHold(): void {
    const holding = holdButton || holdSpace;
    overlay.style.visibility = holding ? 'hidden' : '';
    badge.hidden = !holding;
    verifyBtn.classList.toggle('active', holding);
  }
  const releaseHolds = () => {
    holdButton = holdSpace = false;
    syncHold();
  };
  verifyBtn.addEventListener('pointerdown', (e) => {
    verifyBtn.setPointerCapture(e.pointerId);
    holdButton = true;
    syncHold();
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    verifyBtn.addEventListener(t, () => {
      holdButton = false;
      syncHold();
    });
  }
  verifyBtn.addEventListener('keydown', (e) => e.key === 'Enter' && e.preventDefault()); // space/Enter are handled globally
  verifyBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  const typing = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

  /** True when a keyboard-focused button/link has the target: there Space must keep its normal meaning. */
  const keyboardFocusOnControl = (t: EventTarget | null) =>
    t instanceof HTMLElement && t !== document.body && /^(BUTTON|A|SUMMARY)$/.test(t.tagName) && t.matches(':focus-visible');

  const onKeyDown = (e: KeyboardEvent) => {
    if (typing(e.target)) return;
    if (e.code === 'Space') {
      if (keyboardFocusOnControl(e.target)) return; // keyboard users activate the focused button with Space
      e.preventDefault(); // also stops the focused button from being "clicked" on keyup
      if (!e.repeat) {
        holdSpace = true;
        syncHold();
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey && key === 'z' && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if (mod && !e.altKey && (key === 'y' || (key === 'z' && e.shiftKey))) {
      e.preventDefault();
      doRedo();
    } else if (mod && !e.altKey && key === 'c' && getSelection()?.isCollapsed !== false) {
      // Only when nothing is selected, so copying part of the transcription still works normally.
      e.preventDefault();
      void copy();
    } else if (e.key === 'Escape' && !menu.hidden) {
      menu.hidden = true;
    } else if (e.key === 'Escape' && edit.selectedIndex !== null) {
      apply(select(edit, null));
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || typing(e.target) || (keyboardFocusOnControl(e.target) && !holdSpace)) return;
    e.preventDefault();
    holdSpace = false;
    syncHold();
  };
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  // If the window loses focus with space or the button held, the "up" never arrives: release.
  window.addEventListener('blur', releaseHolds);
  const onVisibility = () => document.hidden && releaseHolds();
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', flushHistory);
  window.addEventListener('resize', syncReference);

  // ---- First paint ----

  layout();
  updateDerived();
  updateControls();
  void (async () => {
    await loadOverlayFonts();
    if (!alive) return;
    rebuildScene(); // panels and letters first, over the dark panel alone
    await new Promise((r) => setTimeout(r, 0)); // let that paint before the heavy blur
    if (!alive) return;
    const t0 = performance.now();
    blurred = blurImage(base);
    blurMs = Math.round(performance.now() - t0);
    repaintOverlay();
    updateDerived();
    history.ensureCreated(edit.detections); // new translations enter RECENT with the blur ready (the thumbnail has it)
  })();

  return () => {
    alive = false;
    resizeObserver.disconnect();
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    // Leaving: save what is pending (and a never-saved new translation) before the canvases are freed.
    history.flush();
    history.ensureCreated(edit.detections);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', flushHistory);
    document.removeEventListener('pointerdown', onDocPointer);
    window.removeEventListener('blur', releaseHolds);
    window.removeEventListener('resize', syncReference);
    clearTimeout(copiedTimer);
    clearTimeout(stampTimer);
    dismissEditToast?.();
    // Free the canvases now: they can be tens of MB each.
    for (const c of [base, overlay, blurred]) if (c) c.width = 0;
  };
};

function renderEmpty(root: HTMLElement): void {
  root.append(
    el(
      'div',
      { class: 'screen' },
      header({ title: 'Translation', onBack: () => navigate('prepare') }),
      el(
        'main',
        { class: 'stub' },
        el('div', { class: 'status error', role: 'status' }, el('div', { class: 'title' }, 'No characters detected'), el('div', { class: 'detail' }, 'Try rotating the image so the text is level.')),
        el(
          'div',
          { class: 'status' },
          el(
            'div',
            { class: 'row-btns' },
            brutalButton({ text: 'Rotate image', onClick: () => navigate('prepare') }),
            brutalButton({ text: 'Home', secondary: true, onClick: () => navigate('home') }),
          ),
        ),
      ),
    ),
  );
}
