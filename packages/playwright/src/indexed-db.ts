import type { Page } from '@playwright/test';
import type { Adapters } from '@semantic-cucumber/system/adapters';

/** The records of a store; none, and nothing created, when the database or the store does not exist. */
export function readIndexedDbRecords(page: Page, database: string, store: string): Promise<readonly unknown[]> {
  return page.evaluate(
    async ({ database, store }) => {
      // `indexedDB.open` would create the database a reading must not leave behind.
      const known = await indexedDB.databases();
      if (!known.some(({ name }) => name === database)) return [];
      const opened = await new Promise<IDBDatabase>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      try {
        if (!opened.objectStoreNames.contains(store)) return [];
        return await new Promise<unknown[]>((resolve, reject) => {
          const reading = opened.transaction(store).objectStore(store).getAll();
          reading.onsuccess = () => resolve(reading.result);
          reading.onerror = () => reject(reading.error);
        });
      } finally {
        opened.close();
      }
    },
    { database, store },
  );
}

/**
 * Puts the records in the store. A database the app has not created yet is created at its declared version with every
 * declared store, so that the app opening that version finds it as its own upgrade would have left it.
 */
export async function seedIndexedDbRecords(page: Page, database: Adapters.IndexedDbShape, store: string, records: readonly unknown[]): Promise<void> {
  const problem = await page.evaluate(
    async ({ database, store, records }) => {
      const opened = await new Promise<IDBDatabase | string>((resolve) => {
        const opening = indexedDB.open(database.name, database.version);
        opening.onupgradeneeded = () => {
          for (const declared of database.stores) {
            if (opening.result.objectStoreNames.contains(declared.name)) continue;
            opening.result.createObjectStore(declared.name, {
              ...(declared.keyPath === undefined ? {} : { keyPath: declared.keyPath }),
              ...(declared.autoIncrement === undefined ? {} : { autoIncrement: declared.autoIncrement }),
            });
          }
        };
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => resolve(String(opening.error?.message ?? opening.error));
      });
      if (typeof opened === 'string') return opened;
      try {
        if (!opened.objectStoreNames.contains(store)) return `the database at version ${opened.version} has no store "${store}"`;
        await new Promise<void>((resolve, reject) => {
          const writing = opened.transaction(store, 'readwrite');
          for (const record of records) writing.objectStore(store).put(record);
          writing.oncomplete = () => resolve();
          writing.onerror = () => reject(writing.error);
        });
        return undefined;
      } finally {
        opened.close();
      }
    },
    { database, store, records },
  );
  if (problem !== undefined) {
    throw new Error(
      `The IndexedDB database "${database.name}" could not take records in "${store}": ${problem}. ` +
        'Declare in the Systems.BrowserDatabase the version the app opens, with every store it creates.',
    );
  }
}
