import { key, store, Systems } from '@semantic-cucumber/system';

export interface Note {
  readonly id: string;
  readonly text: string;
}

export const tabStorage = Systems.BrowserStorage.create({
  name: 'storage:tab',
  area: 'session',
  keys: {
    draft: key<string>('bench.draft', { format: 'text' }),
    seen: key<string>('bench.seen', { format: 'text' }),
    stamp: key<string>('bench.stamp', { format: 'text' }),
  },
});

export const benchCookies = Systems.BrowserStorage.create({
  name: 'storage:cookies',
  area: 'cookies',
  keys: { theme: key<string>('bench.theme', { format: 'text' }) },
});

export const benchDatabase = Systems.BrowserDatabase.create({
  name: 'storage:bench-db',
  database: 'bench',
  version: 1,
  stores: { notes: store<Note>('notes', { keyPath: 'id' }) },
});
