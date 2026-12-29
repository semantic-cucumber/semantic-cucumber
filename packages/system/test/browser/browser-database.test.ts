import { afterEach, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { declaredViews, forgetDeclaredViews } from '../../src/core/declared-views';
import { Systems, indexedStore } from '../../src/index';
import { KeptNow } from '../../src/core/delta';
import type { BrowserClient, IndexedDbShape } from '../../src/browser/browser-client';

interface Note {
  readonly id: string;
  readonly text: string;
}

interface Written {
  readonly database: IndexedDbShape;
  readonly store: string;
  readonly records: readonly unknown[];
}

function browserWithDatabases(held: Record<string, readonly unknown[]> = {}, options: { writes?: boolean } = {}) {
  const written: Written[] = [];
  const client: BrowserClient = {
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async readIndexedDb(database, storeName) {
      return held[`${database}/${storeName}`] ?? [];
    },
    ...(options.writes === false
      ? {}
      : {
          async seedIndexedDb(database: IndexedDbShape, storeName: string, records: readonly unknown[]) {
            written.push({ database, store: storeName, records });
          },
        }),
    async snapshot(projection) {
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return false;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };
  useDrivers({ browser: Drivers.browser(client) });
  return { held, written };
}

const benchDatabase = (version?: number) =>
  Systems.BrowserDatabase.create({
    name: 'storage:bench-db',
    databaseName: 'bench',
    ...(version === undefined ? {} : { version }),
    stores: {
      notes: indexedStore<Note>('notes', { keyPath: 'id' }),
      drafts: indexedStore<string>('drafts', { autoIncrement: true }),
    },
  });

afterEach(() => {
  forgetDrivers();
  forgetDeclaredViews();
});

describe('an IndexedDB database declared as a system', () => {
  it('belongs to the storage family, like the other storages of the browser', () => {
    const database = benchDatabase();

    expect(database.name).toBe('storage:bench-db');
    expect(database.family).toBe('storage');
    expect(declaredViews().map(({ view }) => view)).toContain(database);
  });

  it('leaves the watch of unchecked writes when it says so, like a database view', () => {
    const cache = Systems.BrowserDatabase.create({ name: 'storage:cache-db', databaseName: 'cache', stores: {}, watchUnassertedWrites: false });

    expect(declaredViews().find(({ view }) => view === cache)?.watchUnassertedWrites).toBe(false);
  });

  it('names each store after its view', () => {
    expect(benchDatabase().stores.notes.name).toBe('storage:bench-db.notes');
  });

  it('writes records with every store it declares, so the client can create the database the app will open', async () => {
    const { written } = browserWithDatabases();

    await benchDatabase().stores.notes.write([{ id: 'n1', text: 'buy milk' }]);

    expect(written).toEqual([
      {
        database: {
          name: 'bench',
          version: 1,
          stores: [
            { name: 'notes', keyPath: 'id' },
            { name: 'drafts', autoIncrement: true },
          ],
        },
        store: 'notes',
        records: [{ id: 'n1', text: 'buy milk' }],
      },
    ]);
  });

  it('opens the database at the version it declares, the one the app opens', async () => {
    const { written } = browserWithDatabases();

    await benchDatabase(3).stores.notes.write([]);

    expect(written[0]?.database.version).toBe(3);
  });

  it('reads the records a store holds, none when the browser holds no such store', async () => {
    browserWithDatabases({ 'bench/notes': [{ id: 'n1', text: 'buy milk' }] });

    await expect(benchDatabase().stores.notes.read()).resolves.toEqual([{ id: 'n1', text: 'buy milk' }]);
    await expect(benchDatabase().stores.drafts.read()).resolves.toEqual([]);
  });

  it('says nothing changed since its mark while its store holds the same records', async () => {
    browserWithDatabases({ 'bench/notes': [{ id: 'n1', text: 'buy milk' }] });
    const notes = benchDatabase().stores.notes;

    const mark = await notes.mark();

    await expect(notes.since(mark)).resolves.toBeUndefined();
  });

  it('says what its store holds now once a record was written since its mark', async () => {
    const { held } = browserWithDatabases({ 'bench/notes': [{ id: 'n1', text: 'buy milk' }] });
    const notes = benchDatabase().stores.notes;

    const mark = await notes.mark();
    held['bench/notes'] = [{ id: 'n1', text: 'buy milk' }, { id: 'n2', text: 'kept note' }];

    await expect(notes.since(mark)).resolves.toEqual(new KeptNow([{ id: 'n1', text: 'buy milk' }, { id: 'n2', text: 'kept note' }]));
  });

  it('says nothing changed when another store was written since its mark', async () => {
    const { held } = browserWithDatabases({ 'bench/notes': [{ id: 'n1', text: 'buy milk' }] });
    const notes = benchDatabase().stores.notes;

    const mark = await notes.mark();
    held['bench/drafts'] = [{ id: 'd1', text: 'draft' }];

    await expect(notes.since(mark)).resolves.toBeUndefined();
  });

  it('is read as it stands whatever its mark froze, as a state the browser keeps', async () => {
    const { held } = browserWithDatabases();
    const notes = benchDatabase().stores.notes;

    await notes.mark();
    held['bench/notes'] = [{ id: 'n2', text: 'kept note' }];

    expect(notes.keptByTheBrowser).toBe(true);
    await expect(notes.read()).resolves.toEqual([{ id: 'n2', text: 'kept note' }]);
  });

  it('changes its fingerprint when its store is written, and keeps it when another store moves', async () => {
    const { held } = browserWithDatabases({ 'bench/notes': [] });
    const notes = benchDatabase().stores.notes;

    const before = await notes.fingerprint();
    held['bench/drafts'] = ['a draft'];
    const afterAnotherStore = await notes.fingerprint();
    held['bench/notes'] = [{ id: 'n1', text: 'buy milk' }];

    expect(afterAnotherStore).toBe(before);
    expect(await notes.fingerprint()).not.toBe(before);
  });

  it('says which method the browser client lacks when it cannot write the database', async () => {
    browserWithDatabases({}, { writes: false });

    await expect(benchDatabase().stores.notes.write([])).rejects.toThrow(/seedIndexedDb\(\)/u);
  });
});
