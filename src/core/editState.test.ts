import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, initialEdit, reclassify, redoLast, select, undoLast } from './editState';
import type { Detection } from './types';

const det = (cls: number, conf = 0.6): Detection => ({ box: [0, 0, 0.1, 0.1], cls, conf });
const base = () => initialEdit([det(0), det(1), det(2)]);

describe('edit state', () => {
  it('selects, and selecting the same index again deselects', () => {
    const s = select(base(), 1);
    expect(s.selectedIndex).toBe(1);
    expect(select(s, 1).selectedIndex).toBeNull();
    expect(select(s, 2).selectedIndex).toBe(2);
  });

  it('reclassify marks the character edited with confidence 1 and deselects', () => {
    const s = reclassify(select(base(), 1), 5);
    expect(s.detections[1]).toMatchObject({ cls: 5, conf: 1, edited: true });
    expect(s.detections[0]!.edited).toBeUndefined();
    expect(s.selectedIndex).toBeNull();
    expect(canUndo(s)).toBe(true);
  });

  it('reclassify without a selection does nothing', () => {
    const s = base();
    expect(reclassify(s, 5)).toBe(s);
  });

  it('confirming the same class still counts as an edit', () => {
    const s = reclassify(select(base(), 1), 1);
    expect(s.detections[1]).toMatchObject({ cls: 1, conf: 1, edited: true });
  });

  it('does not mutate previous snapshots', () => {
    const s0 = select(base(), 0);
    const s1 = reclassify(s0, 9);
    expect(s0.detections[0]!.cls).toBe(0);
    expect(s1.undo[0]).toBe(s0.detections);
  });

  it('undo and redo walk the history', () => {
    const s1 = reclassify(select(base(), 0), 7);
    const s2 = reclassify(select(s1, 1), 8);
    const u = undoLast(s2);
    expect(u.detections).toBe(s1.detections);
    expect(canRedo(u)).toBe(true);
    const u2 = undoLast(u);
    expect(u2.detections[0]!.cls).toBe(0);
    expect(canUndo(u2)).toBe(false);
    expect(redoLast(redoLast(u2)).detections).toBe(s2.detections);
  });

  it('a new edit clears the redo stack', () => {
    const s1 = reclassify(select(base(), 0), 7);
    const back = undoLast(s1);
    const s2 = reclassify(select(back, 1), 3);
    expect(canRedo(s2)).toBe(false);
  });

  it('undo and redo on empty stacks return the same state', () => {
    const s = base();
    expect(undoLast(s)).toBe(s);
    expect(redoLast(s)).toBe(s);
  });
});
