import { createHash } from 'node:crypto';
import type { Observable, ObservableForm } from '../core/system';
import { browserDriver } from '../drivers/driver-registry';
import { KeptNow } from '../core/delta';
import type { KeptByTheBrowser } from './kept-by-the-browser';
import type { IndexedDbShape } from './browser-client';
import { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/** What `createObjectStore` receives when the library creates the store before the app does. */
export interface StoreOptions {
  readonly keyPath?: string;
  readonly autoIncrement?: boolean;
}

/** A store a browser database declares, and the type of its records. */
export interface StoreDeclaration<R> {
  readonly store: string;
  readonly options: StoreOptions;
  /** @internal Carries the record type to the store; never set at runtime. */
  readonly record?: R;
}

/**
 * Declares a store of an IndexedDB database, and the type of its records.
 *
 * ```ts
 * stores: { notes: indexedStore<Note>('notes', { keyPath: 'id' }) },
 * ```
 *
 * The options are those the app gives `createObjectStore`. The generic types the records expected; it does not check
 * them.
 */
export function indexedStore<R = unknown>(name: string, options: StoreOptions = {}): StoreDeclaration<R> {
  return { store: name, options };
}

/**
 * One store of a declared browser database: written by a `Given`, read by a `Then` as what it holds now, or compared
 * with what it held at its mark. The fingerprint serves the watch of the writes no phrase checked.
 */
export class IndexedDbStore<R> implements Observable<string, KeptNow<readonly R[]> | undefined>, KeptByTheBrowser<readonly R[]> {
  readonly [BUILT_BY_SEMANTIC_CUCUMBER] = true as const;

  readonly name: string;
  readonly form: ObservableForm = 'state';
  readonly keptByTheBrowser = true;
  readonly semanticFamily = 'state' as const;

  /** @internal */
  static of<R>(view: string, name: string, database: IndexedDbShape, store: string): IndexedDbStore<R> {
    return new IndexedDbStore<R>(view, name, database, store);
  }

  private constructor(
    view: string,
    name: string,
    private readonly database: IndexedDbShape,
    private readonly store: string,
  ) {
    this.name = `${view}.${name}`;
  }

  async write(records: readonly R[]): Promise<void> {
    await browserDriver().seedIndexedDb(this.database, this.store, records);
  }

  async read(): Promise<readonly R[]> {
    return (await browserDriver().indexedDbRecords(this.database.name, this.store)) as readonly R[];
  }

  mark(): Promise<string> {
    return this.fingerprint();
  }

  async since(mark: string): Promise<KeptNow<readonly R[]> | undefined> {
    const records = await this.read();
    return fingerprintOf(records) === mark ? undefined : new KeptNow(records);
  }

  async fingerprint(): Promise<string> {
    return fingerprintOf(await this.read());
  }
}

function fingerprintOf(records: readonly unknown[]): string {
  return `records:${createHash('sha1').update(JSON.stringify(records)).digest('hex')}`;
}
