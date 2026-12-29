import type { Adapters } from '../adapters';
import type { Document } from '../document/document-client';
import { DocumentDriver } from '../document/document.driver';
import type { DocumentEngine } from '../drivers/engines';
import { expectPlainObjects, expectSame, expectThat, type ContractCase } from './contract';

export interface DocumentContractOptionsShape {
  readonly engine: DocumentEngine;
  /** A database the contract may write to. */
  readonly url: string;
  /**
   * Writes a document into the collection through the store's own API, never through the engine, in place of the one of
   * the same `docId`, and resolves once the store holds it. It refreshes nothing for readers: forcing a refresh here
   * would hide the engine that does not refresh before it reads.
   */
  readonly writeAsService: (collection: string, document: Document & { readonly docId: string }) => Promise<unknown>;
  /** The collection the cases write to. Defaults to `contract_documents`. */
  readonly collection?: string;
}

export type DocumentContractOptions = Adapters.DocumentContractOptions;

type ContractDocument = Document & { docId: string; price?: number; product?: { warehouse: string; states: string[] } };

// Past the first page of the usual stores: 10, 20, 100, and MongoDB's first batch of 101.
const LARGE_COLLECTION_SIZE = 150;

export function documentEngineContract(options: DocumentContractOptions): readonly ContractCase[] {
  const collection = options.collection ?? 'contract_documents';
  let opened: DocumentDriver | null = null;
  const driver = (): DocumentDriver => (opened ??= DocumentDriver.of(options.engine.client(options.url)));
  const empty = (): Promise<void> => driver().deleteAll(collection);
  const ids = async (where = {}): Promise<string[]> =>
    (await driver().rows<ContractDocument>(collection, where)).map((document) => document.docId).sort();
  const nested = (docId: string, warehouse: string): ContractDocument => ({ docId, product: { warehouse, states: ['listed', 'in-stock'] } });

  const cases: ContractCase[] = [
    {
      name: 'stores a nested document as it is and reads it back',
      async run() {
        await empty();
        await driver().insert(collection, nested('p1', 'W-1'));
        const [read] = await driver().rows<ContractDocument>(collection);
        expectSame(withoutStoreFields(read), nested('p1', 'W-1'), 'the document read back');
      },
    },
    {
      name: 'filters documents by equality and by a path into nested documents',
      async run() {
        await empty();
        await driver().insert(collection, nested('p1', 'W-1'));
        await driver().insert(collection, nested('p2', 'W-2'));
        expectSame(await ids({ docId: 'p1' }), ['p1'], 'the documents filtered by docId');
        expectSame(await ids({ 'product.warehouse': 'W-2' }), ['p2'], 'the documents filtered by product.warehouse');
      },
    },
    {
      name: 'deletes the documents a filter selects, or the whole collection without one',
      async run() {
        await empty();
        await driver().insert(collection, nested('p1', 'W-1'));
        await driver().insert(collection, nested('p2', 'W-2'));
        await driver().deleteAll(collection, { 'product.warehouse': 'W-1' });
        expectSame(await ids(), ['p2'], 'the documents after a filtered delete');
        await driver().deleteAll(collection);
        expectSame(await ids(), [], 'the documents after deleting the collection');
      },
    },
    {
      name: 'observes what an act created and removed in a collection',
      async run() {
        await empty();
        await driver().insert(collection, nested('p1', 'W-1'));
        const observed = driver().table<ContractDocument>(collection, {}, 'docId');
        const mark = await observed.mark();
        await driver().insert(collection, nested('p2', 'W-1'));
        await driver().deleteAll(collection, { docId: 'p1' });
        const delta = await observed.since(mark);
        expectSame(delta.created.map((document) => document.docId), ['p2'], 'the created documents');
        expectSame(delta.removed.map((document) => document.docId), ['p1'], 'the removed documents');
      },
    },
  ];

  const probe = options.engine.client(options.url);
  const store: ContractStore = { driver, collection, empty, nested, writeAsService: (document) => options.writeAsService(collection, document) };
  cases.push(plainDocumentsCase(driver, collection, empty, nested), ...serviceWriteCases(store), largeCollectionCase(store));
  if (probe.fingerprint !== undefined) cases.push(fingerprintCase(driver, collection, empty, nested), updateFingerprintCase(store));
  // The probe only told whether the client fingerprints: it never connected.
  void probe.close();

  cases.push({
    name: 'closes its connection',
    async run() {
      await driver().close();
      opened = null;
    },
  });
  return cases;
}

type Nested = (docId: string, warehouse: string) => ContractDocument;

interface ContractStore {
  readonly driver: () => DocumentDriver;
  readonly collection: string;
  readonly empty: () => Promise<void>;
  readonly nested: Nested;
  readonly writeAsService: (document: ContractDocument) => Promise<unknown>;
}

function serviceWriteCases({ driver, collection, empty, nested, writeAsService }: ContractStore): readonly ContractCase[] {
  return [
    {
      name: 'reads what the service has just written',
      async run() {
        await empty();
        await writeAsService(nested('p1', 'W-1'));
        const read = await driver().rows<ContractDocument>(collection);
        expectSame(read.map(withoutStoreFields), [nested('p1', 'W-1')], 'the documents read once the service wrote one');
      },
    },
    {
      name: 'observes what the service updated in a collection',
      async run() {
        await empty();
        await writeAsService(nested('p1', 'W-1'));
        const observed = driver().table<ContractDocument>(collection, { docId: 'p1' }, 'docId');
        const changesSince = async (mark: readonly ContractDocument[]) => {
          const delta = await observed.since(mark);
          return [delta.created.length, delta.removed.length, delta.updated.length];
        };
        const mark = await observed.mark();
        expectSame(await changesSince(mark), [0, 0, 0], 'the created, removed and updated documents of a collection at rest');
        await writeAsService(nested('p1', 'W-2'));
        expectSame(await changesSince(mark), [0, 0, 1], 'the created, removed and updated documents');
      },
    },
  ];
}

function largeCollectionCase({ driver, collection, empty, nested, writeAsService }: ContractStore): ContractCase {
  return {
    name: 'reads a large collection whole',
    async run() {
      await empty();
      for (let rank = 0; rank < LARGE_COLLECTION_SIZE; rank += 1) await writeAsService(nested(`p${rank}`, 'W-1'));
      const read = await driver().rows<ContractDocument>(collection);
      expectSame([read.length, new Set(read.map((document) => document.docId)).size], [LARGE_COLLECTION_SIZE, LARGE_COLLECTION_SIZE], 'the documents read, and how many of them differ');
      const filtered = await driver().rows<ContractDocument>(collection, { 'product.warehouse': 'W-1' });
      expectSame(filtered.length, LARGE_COLLECTION_SIZE, 'the documents read through a filter');
      await empty();
    },
  };
}

function plainDocumentsCase(driver: () => DocumentDriver, collection: string, empty: () => Promise<void>, nested: Nested): ContractCase {
  return {
    name: 'reads each document as a plain object',
    async run() {
      await empty();
      await driver().insert(collection, nested('p1', 'W-1'));
      expectPlainObjects(await driver().rows<ContractDocument>(collection), 'document');
    },
  };
}

function fingerprintCase(driver: () => DocumentDriver, collection: string, empty: () => Promise<void>, nested: Nested): ContractCase {
  return {
    name: 'fingerprints a collection: stable at rest, moved by an insert and a delete',
    async run() {
      const fingerprint = (): Promise<string> => fingerprintOf(driver(), collection);
      await empty();
      await driver().insert(collection, nested('p1', 'W-1'));
      const before = await fingerprint();
      expectSame(await fingerprint(), before, 'the fingerprint of an unchanged collection');
      await driver().insert(collection, nested('p2', 'W-1'));
      expectThat((await fingerprint()) !== before, 'An insert left the fingerprint unchanged.');
      await driver().deleteAll(collection, { docId: 'p2' });
      expectSame(await fingerprint(), before, 'the fingerprint back to the same content');
    },
  };
}

// Each write changes one thing, the last one decimals that round to the same number, which a hash made for an index drops.
function updateFingerprintCase({ driver, collection, empty, writeAsService }: ContractStore): ContractCase {
  const writes: ReadonlyArray<readonly [string, ContractDocument]> = [
    ['a text', { docId: 'p1', label: 'lamb', price: 19.1, product: { warehouse: 'W-1', states: [] } }],
    ['a nested field', { docId: 'p1', label: 'lamb', price: 19.1, product: { warehouse: 'W-2', states: [] } }],
    ['the decimals of a number', { docId: 'p1', label: 'lamb', price: 19.4, product: { warehouse: 'W-2', states: [] } }],
    ['a list', { docId: 'p1', label: 'lamb', price: 19.4, product: { warehouse: 'W-2', states: ['in-stock'] } }],
  ];
  return {
    name: 'fingerprints what the service updates, a decimal included',
    async run() {
      await empty();
      await writeAsService({ docId: 'p1', label: 'lamp', price: 19.1, product: { warehouse: 'W-1', states: [] } });
      const fingerprints = async (): Promise<string[]> =>
        Promise.all([fingerprintOf(driver(), collection), fingerprintOf(driver(), collection, { docId: 'p1' })]);
      let before = await fingerprints();
      for (const [changed, document] of writes) {
        await writeAsService(document);
        const after = await fingerprints();
        expectThat(after[0] !== before[0] && after[1] !== before[1], `An update of ${changed} left the fingerprint unchanged.`);
        before = after;
      }
    },
  };
}

function fingerprintOf(driver: DocumentDriver, collection: string, where: Readonly<Record<string, string>> = {}): Promise<string> {
  const read = driver.table(collection, where).fingerprint;
  expectThat(read !== undefined, 'The client declares a fingerprint, but the collection exposes none.');
  return (read as () => Promise<string>)();
}

/** What the store adds on its own (Mongo's `_id`) is not part of what was written. */
function withoutStoreFields(document: Document | undefined): Document | undefined {
  if (document === undefined) return undefined;
  const { _id: _ignored, ...written } = document;
  return written;
}
