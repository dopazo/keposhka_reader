import { describe, expect, it } from 'vitest';
import { fileStamp, idsToDrop, maxHistoryEntries, parseDetections, serializeDetections, shortDate } from './history';
import type { Detection } from './types';

const dets: Detection[] = [
  { box: [0.1, 0.2, 0.3, 0.4], cls: 5, conf: 0.93 },
  { box: [0.5, 0.2, 0.6, 0.4], cls: 69, conf: 1, edited: true },
];

describe('detections serialization', () => {
  it('round-trips, keeping the edited flag only when set', () => {
    const back = parseDetections(serializeDetections(dets));
    expect(back).toEqual(dets);
    expect(back![0]).not.toHaveProperty('edited');
  });

  it('rejects unreadable or invalid data', () => {
    expect(parseDetections('not json')).toBeNull();
    expect(parseDetections('null')).toBeNull();
    expect(parseDetections(JSON.stringify({ version: 2, detections: [] }))).toBeNull();
    expect(parseDetections(JSON.stringify({ version: 1 }))).toBeNull();
  });

  it('rejects out of range classes, confidences and malformed boxes', () => {
    const bad = (d: unknown) => parseDetections(JSON.stringify({ version: 1, detections: [d] }));
    expect(bad({ box: [0, 0, 1, 1], cls: 70, conf: 0.5 })).toBeNull();
    expect(bad({ box: [0, 0, 1, 1], cls: -1, conf: 0.5 })).toBeNull();
    expect(bad({ box: [0, 0, 1, 1], cls: 1.5, conf: 0.5 })).toBeNull();
    expect(bad({ box: [0, 0, 1, 1], cls: 1, conf: 1.2 })).toBeNull();
    expect(bad({ box: [0, 0, 1], cls: 1, conf: 0.5 })).toBeNull();
    expect(bad({ box: [0, 0, 1, 'x'], cls: 1, conf: 0.5 })).toBeNull();
    expect(bad(null)).toBeNull();
  });

  it('accepts an empty list', () => {
    expect(parseDetections(serializeDetections([]))).toEqual([]);
  });
});

describe('idsToDrop', () => {
  it('keeps the most recently updated entries', () => {
    const entries = Array.from({ length: 23 }, (_, i) => ({ id: `e${i}`, updatedAt: i }));
    const drop = idsToDrop(entries);
    expect(drop).toHaveLength(23 - maxHistoryEntries);
    expect(new Set(drop)).toEqual(new Set(['e0', 'e1', 'e2']));
  });

  it('drops nothing under the limit', () => {
    expect(idsToDrop([{ id: 'a', updatedAt: 1 }])).toEqual([]);
  });
});

describe('date formatting', () => {
  const t = new Date(2026, 9, 25, 9, 5, 7);
  it('builds file stamps and short dates', () => {
    expect(fileStamp(t)).toBe('20261025_090507');
    expect(shortDate(t)).toBe('25/10 09:05');
  });
});
