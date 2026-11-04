import { describe, expect, it } from 'vitest';
import { firstImage, isImageFile } from './imageFile';

describe('isImageFile', () => {
  it('trusts the MIME type when present', () => {
    expect(isImageFile({ name: 'a.bin', type: 'image/png' })).toBe(true);
    expect(isImageFile({ name: 'a.png', type: 'application/pdf' })).toBe(false);
  });

  it('falls back to the extension without a MIME type', () => {
    expect(isImageFile({ name: 'Photo.JPG', type: '' })).toBe(true);
    expect(isImageFile({ name: 'notes.txt', type: '' })).toBe(false);
    expect(isImageFile({ name: 'noext', type: '' })).toBe(false);
  });
});

describe('firstImage', () => {
  it('skips non-images', () => {
    const files = [
      { name: 'a.txt', type: 'text/plain' },
      { name: 'b.png', type: 'image/png' },
      { name: 'c.png', type: 'image/png' },
    ];
    expect(firstImage(files)?.name).toBe('b.png');
    expect(firstImage([files[0]!])).toBeNull();
  });
});
