import { describe, expect, it } from 'vitest';
import { characterLabel, describeConfidence, moveInOrder } from './accessibility';
import { classLabels } from './labels';
import type { Detection } from './types';

const det = (label: string, conf: number, edited = false): Detection => ({
  box: [0, 0, 1, 1],
  cls: classLabels.indexOf(label),
  conf,
  ...(edited ? { edited: true } : {}),
});

describe('describeConfidence', () => {
  it('uses the same cut-offs as the colors (green > 0.80, red < 0.50)', () => {
    expect(describeConfidence(det('A', 0.93))).toBe('high confidence, 93%');
    expect(describeConfidence(det('A', 0.8))).toBe('medium confidence, 80%');
    expect(describeConfidence(det('A', 0.5))).toBe('medium confidence, 50%');
    expect(describeConfidence(det('A', 0.49))).toBe('low confidence, 49%');
  });

  it('says corrected for edited characters', () => {
    expect(describeConfidence(det('A', 1, true))).toBe('corrected');
  });
});

describe('characterLabel', () => {
  it('combines the spoken label and the confidence', () => {
    expect(characterLabel(det('A', 0.93))).toBe('uppercase A, high confidence, 93%');
    expect(characterLabel(det('ch', 0.6))).toBe('lowercase ch, medium confidence, 60%');
    expect(characterLabel(det('7', 0.2))).toBe('7, low confidence, 20%');
  });
});

describe('moveInOrder', () => {
  const order = [4, 2, 0, 1, 3];
  it('moves through the reading order and clamps at the ends', () => {
    expect(moveInOrder(order, 2, 1)).toBe(0);
    expect(moveInOrder(order, 2, -1)).toBe(4);
    expect(moveInOrder(order, 4, -1)).toBe(4);
    expect(moveInOrder(order, 3, 1)).toBe(3);
    expect(moveInOrder(order, 4, 3)).toBe(1);
  });

  it('falls back to the first when the current one is unknown', () => {
    expect(moveInOrder(order, 99, 1)).toBe(4);
  });
});
