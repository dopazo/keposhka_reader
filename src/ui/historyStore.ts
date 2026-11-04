import { idsToDrop, parseDetections, serializeDetections } from '../core/history';
import type { Detection } from '../core/types';

/**
 * RECENT, persisted in IndexedDB (nothing leaves the device). Two stores so that listing never touches the images:
 * `meta` (id, updatedAt, thumbnail, detections as JSON) and `images` (id -> working image as JPEG).
 */
const dbName = 'keposhka-reader';

export interface HistoryItem {
  id: string;
  updatedAt: number;
  thumb: Blob;
}

interface MetaRecord extends HistoryItem {
  detections: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta', { keyPath: 'id' });
      req.result.createObjectStore('images', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
  // A failed open (private mode, blocked) must not stick: the next call tries again.
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

const promisify = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });

/** Entries from the most recent to the oldest (without their images). */
export async function listHistory(): Promise<HistoryItem[]> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  const all = await promisify<MetaRecord[]>(tx.objectStore('meta').getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, updatedAt, thumb }) => ({ id, updatedAt, thumb }));
}

/** Creates an entry at the front; entries beyond the limit are deleted (both stores, same transaction). */
export async function addHistory(entry: { image: Blob; thumb: Blob; detections: readonly Detection[] }): Promise<string> {
  const db = await openDb();
  const id = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
  const tx = db.transaction(['meta', 'images'], 'readwrite');
  const meta = tx.objectStore('meta');
  const finished = done(tx);
  meta.put({ id, updatedAt: Date.now(), thumb: entry.thumb, detections: serializeDetections(entry.detections) } satisfies MetaRecord);
  tx.objectStore('images').put({ id, image: entry.image });
  const all = await promisify<MetaRecord[]>(meta.getAll());
  for (const old of idsToDrop(all)) {
    meta.delete(old);
    tx.objectStore('images').delete(old);
  }
  await finished;
  return id;
}

/** Rewrites detections and thumbnail and moves the entry to the front. False if it no longer exists. */
export async function updateHistory(id: string, entry: { thumb: Blob; detections: readonly Detection[] }): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  const meta = tx.objectStore('meta');
  const finished = done(tx);
  const current = await promisify<MetaRecord | undefined>(meta.get(id));
  if (!current) {
    await finished;
    return false;
  }
  meta.put({ id, updatedAt: Date.now(), thumb: entry.thumb, detections: serializeDetections(entry.detections) } satisfies MetaRecord);
  await finished;
  return true;
}

/** The saved working image and detections, or null if missing or damaged. */
export async function loadHistory(id: string): Promise<{ image: Blob; detections: Detection[] } | null> {
  const db = await openDb();
  const tx = db.transaction(['meta', 'images'], 'readonly');
  const [meta, image] = await Promise.all([
    promisify<MetaRecord | undefined>(tx.objectStore('meta').get(id)),
    promisify<{ image: Blob } | undefined>(tx.objectStore('images').get(id)),
  ]);
  const detections = meta ? parseDetections(meta.detections) : null;
  return image && detections ? { image: image.image, detections } : null;
}
