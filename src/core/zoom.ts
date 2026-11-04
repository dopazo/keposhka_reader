export const minZoom = 1;
export const maxZoom = 4; // more zoom only shows the blur artifacts

/**
 * View of a stage (the fitted image, `stageW` x `stageH` px) inside a viewer (`viewW` x `viewH`). The stage sits at
 * (`ox`, `oy`) when `scale` is 1 (centred); `tx`/`ty` are the extra translation applied together with `scale`, which
 * grows from the stage's top-left corner.
 */
export interface View {
  scale: number;
  tx: number;
  ty: number;
}

export interface Geometry {
  stageW: number;
  stageH: number;
  viewW: number;
  viewH: number;
  ox: number;
  oy: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Limits the scale and keeps the image covering the viewer (centred when smaller than it). */
export function clampView(v: View, g: Geometry): View {
  const scale = clamp(v.scale, minZoom, maxZoom);
  const axis = (t: number, stage: number, view: number, o: number) => {
    const size = stage * scale;
    const left = size <= view ? (view - size) / 2 : clamp(o + t, view - size, 0);
    return left - o;
  };
  return { scale, tx: axis(v.tx, g.stageW, g.viewW, g.ox), ty: axis(v.ty, g.stageH, g.viewH, g.oy) };
}

/** Zooms by `factor` keeping the viewer point (`px`, `py`) fixed over the same image point. */
export function zoomAt(v: View, factor: number, px: number, py: number, g: Geometry): View {
  const scale = clamp(v.scale * factor, minZoom, maxZoom);
  const qx = (px - g.ox - v.tx) / v.scale;
  const qy = (py - g.oy - v.ty) / v.scale;
  return clampView({ scale, tx: px - g.ox - scale * qx, ty: py - g.oy - scale * qy }, g);
}
