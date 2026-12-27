/**
 * A device copy of the wardrobe, shown while the server is waking up.
 * Cleared on sign-in, sign-out and whenever the session is rejected.
 */
const LIST_KEY = "styleo_wardrobe";
const IMAGE_CACHE = "styleo-images";
const MAX_ITEMS = 100;

export function saveWardrobe(items: unknown[]): void {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Storage full or blocked: the app works without the copy.
  }
}

export function loadWardrobe<T>(): T[] {
  try {
    const items = JSON.parse(localStorage.getItem(LIST_KEY) ?? "[]");
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export const hasOfflineData = (): boolean => loadWardrobe().length > 0;

export async function readImage(id: string): Promise<Blob | null> {
  try {
    const hit = await (await caches.open(IMAGE_CACHE)).match(`/offline-image/${id}`);
    return hit ? await hit.blob() : null;
  } catch {
    return null;
  }
}

export async function saveImage(id: string, blob: Blob): Promise<void> {
  try {
    const store = await caches.open(IMAGE_CACHE);
    await store.put(`/offline-image/${id}`, new Response(blob));
  } catch {
    // Cache Storage is unavailable in some private modes.
  }
}

export async function clearOfflineData(): Promise<void> {
  try {
    localStorage.removeItem(LIST_KEY);
    await caches.delete(IMAGE_CACHE);
  } catch {
    // Nothing stored, or storage blocked.
  }
}
