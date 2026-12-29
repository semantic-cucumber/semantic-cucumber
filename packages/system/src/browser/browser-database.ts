import type { System } from '../core/system';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from '../core/view-declaration';
import type { IndexedDbShape } from './browser-client';
import { IndexedDbStore, type StoreDeclaration } from './indexed-db-store';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/**
 * An IndexedDB database the application keeps in the browser, declared like a database on the back: its name, the
 * version the app opens, its stores. `class X extends Systems.BrowserDatabase.with({ name, databaseName, stores })` when it
 * has behaviour, `Systems.BrowserDatabase.create(…)` otherwise.
 */
export abstract class BrowserDatabaseSystem implements System {
  declare readonly name: string;

  readonly family = 'storage';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: BrowserDatabaseDeclaration<StoreDeclarations>) {
    declareView(this, seal, 'BrowserDatabase', declaration);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Catalog extends Systems.BrowserDatabase.with({ name: 'catalog', databaseName: 'catalog', stores }) {}
   * const catalog = Catalog.create();
   * ```
   */
  static with<T extends StoreDeclarations>(
    declaration: BrowserDatabaseDeclaration<T>,
  ): DeclaredView<BrowserDatabaseSystem, { readonly stores: StoresGroup<T> }> {
    class Declared extends BrowserDatabaseSystem {
      override readonly name = declaration.name;
      readonly stores = declareStores(this.name, shapeOf(declaration), declaration.stores);

      constructor(seal: DeclarationSeal) {
        super(seal, declaration);
      }
    }
    return creatableOnlyByDeclaration(Declared);
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const catalog = Systems.BrowserDatabase.create({ name: 'catalog', databaseName: 'catalog', stores });
   * ```
   */
  static create<T extends StoreDeclarations>(
    declaration: BrowserDatabaseDeclaration<T>,
  ): BrowserDatabaseSystem & { readonly stores: StoresGroup<T> } {
    return BrowserDatabaseSystem.with(declaration).create();
  }
}

/** The browser deletes its databases between two scenarios itself: a declared database has nothing to reset. */
export interface BrowserDatabaseDeclaration<T extends StoreDeclarations> {
  readonly name: string;
  readonly databaseName: string;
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
    name: declaration.databaseName,
    version: declaration.version ?? 1,
    stores: Object.values(declaration.stores).map(({ store, options }) => ({ name: store, ...options })),
  };
}

function declareStores<T extends StoreDeclarations>(view: string, database: IndexedDbShape, declared: T): StoresGroup<T> {
  const group: Record<string, IndexedDbStore<unknown>> = {};
  for (const [name, declaration] of Object.entries(declared)) group[name] = IndexedDbStore.of(view, name, database, declaration.store);
  return group as StoresGroup<T>;
}
