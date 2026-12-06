import type { Document } from '../document/document-client';
import { DocumentDriver } from '../document/document.driver';
import type { DocumentEngine } from '../drivers/engines';
import { expectPlainObjects, expectSame, expectThat, type ContractCase } from './contract';

export interface DocumentContractOptions {
  readonly engine: DocumentEngine;
  /** A database the contract may write to. */
  readonly url: string;
  /** The collection the cases write to. Defaults to `contract_documents`. */
  readonly collection?: string;
}

type ContractDocument = Document & { docId: string; product?: { warehouse: string; states: string[] } };

/**
 * What a document engine must do for a `Systems.DocumentDatabase` view to read the same on it as
 * on Mongo: nested documents stored as they are, filters by equality and by path, writes to prepare
 * a scenario, a collection's delta — and, when the client declares one, a fingerprint that moves
 * with the content.
 */
export function documentEngineContract(options: DocumentContractOptions): readonly ContractCase[] {
  const collection = options.collection ?? 'contract_documents';
  let opened: DocumentDriver | null = null;
  const driver = (): DocumentDriver => (opened ??= new DocumentDriver(options.engine.client(options.url)));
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
  cases.push(plainDocumentsCase(driver, collection, empty, nested));
  if (probe.fingerprint !== undefined) cases.push(fingerprintCase(driver, collection, empty, nested));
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
      const fingerprint = async (): Promise<string> => {
        const read = driver().table(collection).fingerprint;
        expectThat(read !== undefined, 'The client declares a fingerprint, but the collection exposes none.');
        return (read as () => Promise<string>)();
      };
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

/** What the store adds on its own (Mongo's `_id`) is not part of what was written. */
function withoutStoreFields(document: Document | undefined): Document | undefined {
  if (document === undefined) return undefined;
  const { _id: _ignored, ...written } = document;
  return written;
}
