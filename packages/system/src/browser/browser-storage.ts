import type { System } from '../core/system';
import type { DeclaredView } from '../core/tables';
import { declarationSeal, declareView, type DeclarationSeal } from '../core/view-declaration';
import { StorageKey, type StorageKeyDeclaration } from './storage-key';
import type { StorageArea } from './browser-client';

/**
 * What the browser keeps for the application under keys, in `localStorage`, `sessionStorage` or its cookies, declared
 * like a database on the back: the scenario sets it in a `Given.Fact` before the app loads, and a `Then` reads it.
 * `class X extends Systems.BrowserStorage.with({ name, area, keys })` when it has behaviour,
 * `Systems.BrowserStorage.create(…)` otherwise.
 */
export abstract class BrowserStorageSystem implements System {
  declare readonly name: string;
  declare readonly area: StorageArea;

  readonly family = 'storage';

  protected constructor(seal: DeclarationSeal, declaration: BrowserStorageDeclaration<StorageKeysDeclarations>) {
    declareView(this, seal, 'BrowserStorage', declaration);
  }

  static with<T extends StorageKeysDeclarations>(
    declaration: BrowserStorageDeclaration<T>,
  ): DeclaredView<BrowserStorageSystem, { readonly keys: StorageKeysGroup<T> }> {
    class Declared extends BrowserStorageSystem {
      override readonly name = declaration.name;
      override readonly area = declaration.area;
      readonly keys = declareStorageKeys(this.name, declaration.area, declaration.keys);

      constructor() {
        super(declarationSeal(), declaration);
      }
    }
    return Declared;
  }

  static create<T extends StorageKeysDeclarations>(
    declaration: BrowserStorageDeclaration<T>,
  ): BrowserStorageSystem & { readonly keys: StorageKeysGroup<T> } {
    return new (BrowserStorageSystem.with(declaration))();
  }
}

/** The browser empties its storage between two scenarios itself: a declared storage has nothing to reset. */
export interface BrowserStorageDeclaration<T extends StorageKeysDeclarations> {
  readonly name: string;
  readonly area: StorageArea;
  readonly keys: T;
  /** `false` takes its keys or stores out of the watch of the writes that no effect phrase checks. */
  readonly watchUnassertedWrites?: boolean;
}

export type StorageKeysDeclarations = Record<string, StorageKeyDeclaration<any>>;

type ValueOf<D> = D extends StorageKeyDeclaration<infer V> ? V : unknown;

export type StorageKeysGroup<T extends StorageKeysDeclarations> = {
  readonly [K in keyof T]: StorageKey<ValueOf<T[K]>>;
};

function declareStorageKeys<T extends StorageKeysDeclarations>(view: string, area: StorageArea, declared: T): StorageKeysGroup<T> {
  const group: Record<string, StorageKey<unknown>> = {};
  for (const [name, declaration] of Object.entries(declared)) group[name] = new StorageKey(view, area, name, declaration);
  return group as StorageKeysGroup<T>;
}
