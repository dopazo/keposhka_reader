/** Extensions accepted when the browser gives no MIME type (some drag and drop sources). */
export const imageExtensions: readonly string[] = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'];

/** Whether a dropped, pasted or picked file looks like an image the browser can decode. */
export function isImageFile(file: { name: string; type: string }): boolean {
  if (file.type) return file.type.startsWith('image/');
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return imageExtensions.includes(ext);
}

/** First image among the given files, or null. */
export function firstImage<T extends { name: string; type: string }>(files: Iterable<T>): T | null {
  for (const f of files) if (isImageFile(f)) return f;
  return null;
}
