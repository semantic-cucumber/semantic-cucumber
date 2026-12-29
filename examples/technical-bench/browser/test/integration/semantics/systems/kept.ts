import { storageKey, indexedStore, Systems } from '@semantic-cucumber/system';

export interface Note {
  readonly id: string;
  readonly text: string;
}

export const tabStorage = Systems.BrowserStorage.create({
  name: 'storage:tab',
  area: 'sessionStorage',
  keys: {
    draft: storageKey<string>('bench.draft', { format: 'text' }),
    seen: storageKey<string>('bench.seen', { format: 'text' }),
    stamp: storageKey<string>('bench.stamp', { format: 'text' }),
  },
});

export const benchCookies = Systems.BrowserStorage.create({
  name: 'storage:cookies',
  area: 'cookies',
  keys: { theme: storageKey<string>('bench.theme', { format: 'text' }) },
});

export const benchDatabase = Systems.BrowserDatabase.create({
  name: 'storage:bench-db',
  databaseName: 'bench',
  version: 1,
  stores: { notes: indexedStore<Note>('notes', { keyPath: 'id' }) },
});
