import type { Page } from '@playwright/test';

/** The two Web Storage areas of the origin open in the page. */
export type WebStorageArea = 'localStorage' | 'sessionStorage';

export function readWebStorage(page: Page, area: WebStorageArea): Promise<Record<string, string>> {
  return page.evaluate((name) => {
    const storage = window[name];
    return Object.fromEntries(Object.keys(storage).map((key) => [key, storage.getItem(key) ?? '']));
  }, area);
}

export async function seedWebStorage(page: Page, area: WebStorageArea, entries: Record<string, string>): Promise<void> {
  await page.evaluate(
    ({ name, seed }) => {
      for (const [key, value] of Object.entries(seed)) window[name].setItem(key, value);
    },
    { name: area, seed: entries },
  );
}

export async function removeWebStorageKeys(page: Page, keys: Readonly<Record<WebStorageArea, readonly string[]>>): Promise<void> {
  if (keys.localStorage.length + keys.sessionStorage.length === 0) return;
  await page.evaluate((removed) => {
    for (const key of removed.localStorage) localStorage.removeItem(key);
    for (const key of removed.sessionStorage) sessionStorage.removeItem(key);
  }, keys);
}

/** Both storages and every IndexedDB database of the origin: what the app of the scenario before left there. */
export async function forgetOriginStorage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const databases = await indexedDB.databases();
    await Promise.all(
      databases.map(
        ({ name }) =>
          new Promise<void>((resolve) => {
            if (name === undefined) return resolve();
            const deletion = indexedDB.deleteDatabase(name);
            deletion.onsuccess = deletion.onerror = deletion.onblocked = () => resolve();
          }),
      ),
    );
  });
}
