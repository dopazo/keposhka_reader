import { describe, expect, it } from 'vitest';
import { parseRoute, routeHash } from './route';

describe('parseRoute', () => {
  it('maps known hashes', () => {
    expect(parseRoute('#/prepare')).toBe('prepare');
    expect(parseRoute('#/translation')).toBe('translation');
    expect(parseRoute('#/')).toBe('home');
  });

  it('falls back to home for empty or unknown hashes', () => {
    expect(parseRoute('')).toBe('home');
    expect(parseRoute('#')).toBe('home');
    expect(parseRoute('#/nope')).toBe('home');
  });

  it('ignores sub-paths and query strings', () => {
    expect(parseRoute('#/translation/42')).toBe('translation');
    expect(parseRoute('#/prepare?x=1')).toBe('prepare');
  });

  it('round-trips with routeHash', () => {
    for (const r of ['home', 'prepare', 'translation'] as const) expect(parseRoute(routeHash(r))).toBe(r);
  });
});
