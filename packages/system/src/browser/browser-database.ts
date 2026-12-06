import type { System } from '../core/system';
import type { DeclaredView } from '../core/tables';
import { declarationSeal, declareView, type DeclarationSeal } from '../core/view-declaration';
import type { IndexedDbShape } from './browser-client';
import { IndexedDbStore, type StoreDeclaration } from './indexed-db-store';

/**
 * An IndexedDB database the application keeps in the browser, declared like a database on the back: its name, the
 * version the app opens, its stores. `class X extends Systems.BrowserDatabase.with({ name, database, stores })` when it
 * has behaviour, `Systems.BrowserDatabase.create(…)` otherwise.
 */
export abstract class BrowserDatabaseSystem implements System {
  declare readonly name: string;

  readonly family = 'storage';

  protected constructor(seal: DeclarationSeal, declaration: BrowserDatabaseDeclaration<StoreDeclarations>) {
    declareView(this, seal, 'BrowserDatabase', declaration);
  }

  static with<T extends StoreDeclarations>(
    declaration: BrowserDatabaseDeclaration<T>,
  ): DeclaredView<BrowserDatabaseSystem, { readonly stores: StoresGroup<T> }> {
    class Declared extends BrowserDatabaseSystem {
      override readonly name = declaration.name;
      readonly stores = declareStores(this.name, shapeOf(declaration), declaration.stores);

      constructor() {
        super(declarationSeal(), declaration);
      }
    }
    return Declared;
  }

  static create<T extends StoreDeclarations>(
    declaration: BrowserDatabaseDeclaration<T>,
  ): BrowserDatabaseSystem & { readonly stores: StoresGroup<T> } {
    return new (BrowserDatabaseSystem.with(declaration))();
  }
}

/** The browser deletes its databases between two scenarios itself: a declared database has nothing to reset. */
export interface BrowserDatabaseDeclaration<T extends StoreDeclarations> {
  readonly name: string;
  readonly database: string;
  /** The version the application opens; 1 when omitted. A lower one would make the app upgrade over the seeded records. */
  readonly version?: number;
  readonly stores: T;
  /** `false` takes its keys or stores out of the watch of the writes that no effect phrase checks. */
  readonly watchUnassertedWrites?: boolean;
}

export type StoreDeclarations = Record<string, StoreDeclaration<any>>;

type RecordOf<D> = D extends StoreDeclaration<infer R> ? R : unknown;

export type StoresGroup<T extends StoreDeclarations> = {
  readonly [K in keyof T]: IndexedDbStore<RecordOf<T[K]>>;
};

function shapeOf(declaration: BrowserDatabaseDeclaration<StoreDeclarations>): IndexedDbShape {
  return {
    name: declaration.database,
    version: declaration.version ?? 1,
    stores: Object.values(declaration.stores).map(({ store, options }) => ({ name: store, ...options })),
  };
}

function declareStores<T extends StoreDeclarations>(view: string, database: IndexedDbShape, declared: T): StoresGroup<T> {
  const group: Record<string, IndexedDbStore<unknown>> = {};
  for (const [name, declaration] of Object.entries(declared)) group[name] = new IndexedDbStore(view, name, database, declaration.store);
  return group as StoresGroup<T>;
}
