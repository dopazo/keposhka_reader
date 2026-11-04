import { numClasses } from './labels';
import type { Box, Detection } from './types';

/** How many translations RECENT keeps. */
export const maxHistoryEntries = 20;

const formatVersion = 1;

/** Serializes the detections (with the user's corrections) as stored with a history entry. */
export function serializeDetections(detections: readonly Detection[]): string {
  return JSON.stringify({
    version: formatVersion,
    detections: detections.map((d) => ({ box: d.box, cls: d.cls, conf: d.conf, edited: d.edited === true })),
  });
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Parses `serializeDetections` output. Returns null if it is unreadable or invalid (the entry is then unusable). */
export function parseDetections(text: string): Detection[] | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const list = (json as { version?: unknown; detections?: unknown } | null)?.detections;
  if ((json as { version?: unknown } | null)?.version !== formatVersion || !Array.isArray(list)) return null;
  const out: Detection[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const box = item?.box;
    if (!Array.isArray(box) || box.length !== 4 || !box.every(isNumber)) return null;
    const { cls, conf } = item;
    if (!Number.isInteger(cls) || (cls as number) < 0 || (cls as number) >= numClasses) return null;
    if (!isNumber(conf) || conf < 0 || conf > 1) return null;
    out.push({ box: box as unknown as Box, cls: cls as number, conf, ...(item.edited === true ? { edited: true } : {}) });
  }
  return out;
}

/** Ids to delete so that at most `max` entries remain, keeping the most recently updated. */
export function idsToDrop(entries: readonly { id: string; updatedAt: number }[], max = maxHistoryEntries): string[] {
  return [...entries]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(max)
    .map((e) => e.id);
}

const two = (v: number) => String(v).padStart(2, '0');

/** `20261025_101500`: for file names (sorts by date, no characters reserved on Windows). */
export function fileStamp(t: Date): string {
  return `${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}_${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}`;
}

/** `25/10 10:15`: short date for the UI. */
export function shortDate(t: Date): string {
  return `${two(t.getDate())}/${two(t.getMonth() + 1)} ${two(t.getHours())}:${two(t.getMinutes())}`;
}
