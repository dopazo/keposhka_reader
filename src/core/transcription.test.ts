import { describe, expect, it } from 'vitest';
import { qualitySummary, transcribe } from './transcription';
import { keposhkaChar, spokenLabel } from './labels';
import type { Detection } from './types';

const d = (cls: number, conf: number, edited = false): Detection => ({ box: [0, 0, 0, 0], cls, conf, edited });

describe('transcribe', () => {
  it('líneas, palabras y marca ? en baja confianza', () => {
    const dets = [d(10, 0.9), d(11, 0.49), d(12, 0.5), d(16, 0.95)]; // A a? B CH
    expect(transcribe(dets, [[[0, 1], [2]], [[3]]])).toBe('Aa? B\nCH');
  });

  it('una detección editada no lleva ? y cuenta como verde', () => {
    const dets = [d(10, 0.3, true)];
    expect(transcribe(dets, [[[0]]])).toBe('A');
    const q = qualitySummary(dets);
    expect([q.green, q.yellow, q.red]).toEqual([1, 0, 0]);
  });
});

describe('qualitySummary', () => {
  it('cortes 0.80 y 0.50 y aviso con más de 40% rojo', () => {
    const q = qualitySummary([d(0, 0.81), d(0, 0.8), d(0, 0.5), d(0, 0.49), d(0, 0.3)]);
    expect([q.green, q.yellow, q.red]).toEqual([1, 2, 2]);
    expect(q.redFraction).toBe(0.4);
    expect(q.isLowQuality).toBe(false); // exactamente 40% no avisa
    expect(qualitySummary([d(0, 0.3), d(0, 0.9)]).isLowQuality).toBe(true);
    expect(qualitySummary([]).isLowQuality).toBe(false);
  });

  it('isApproved solo si todo es verde o corregido', () => {
    expect(qualitySummary([d(0, 0.9), d(0, 0.2, true)]).isApproved).toBe(true);
    expect(qualitySummary([d(0, 0.9), d(0, 0.7)]).isApproved).toBe(false);
    expect(qualitySummary([]).isApproved).toBe(false);
  });
});

describe('labels', () => {
  it('dígrafos con caracteres especiales de la fuente', () => {
    expect(['CH', 'ch', 'GH', 'gh', 'TH', 'th', 'SH', 'sh', 'A'].map(keposhkaChar)).toEqual(['(', ')', '\\', '|', '[', ']', '{', '}', 'A']);
  });

  it('etiqueta hablada distingue mayúsculas', () => {
    expect(spokenLabel('A')).toBe('A mayúscula');
    expect(spokenLabel('ch')).toBe('ch minúscula');
    expect(spokenLabel('7')).toBe('7');
  });
});
