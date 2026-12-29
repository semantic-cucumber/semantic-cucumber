import type { System } from '../core/system';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from '../core/view-declaration';
import { StorageKey, type StorageKeyDeclaration } from './storage-key';
import type { StorageArea } from './browser-client';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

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

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: BrowserStorageDeclaration<StorageKeysDeclarations>) {
    declareView(this, seal, 'BrowserStorage', declaration);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Preferences extends Systems.BrowserStorage.with({ name: 'preferences', area: 'localStorage', keys }) {}
   * const preferences = Preferences.create();
   * ```
   */
  static with<T extends StorageKeysDeclarations>(
    declaration: BrowserStorageDeclaration<T>,
  ): DeclaredView<BrowserStorageSystem, { readonly keys: StorageKeysGroup<T> }> {
    class Declared extends BrowserStorageSystem {
      override readonly name = declaration.name;
      override readonly area = declaration.area;
      readonly keys = declareStorageKeys(this.name, declaration.area, declaration.keys);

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
   * const preferences = Systems.BrowserStorage.create({ name: 'preferences', area: 'localStorage', keys });
   * ```
   */
  static create<T extends StorageKeysDeclarations>(
    declaration: BrowserStorageDeclaration<T>,
  ): BrowserStorageSystem & { readonly keys: StorageKeysGroup<T> } {
    return BrowserStorageSystem.with(declaration).create();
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

const STORAGE_AREAS: readonly string[] = ['localStorage', 'sessionStorage', 'cookies'] satisfies readonly StorageArea[];

// Without a type check, an unknown area would fail at the first read with a message that names neither.
function refuseUnknownArea(view: string, area: string): void {
  if (STORAGE_AREAS.includes(area)) return;
  throw new Error(`The storage "${view}" declares the area "${area}", which does not exist. Write localStorage, sessionStorage or cookies.`);
}

function declareStorageKeys<T extends StorageKeysDeclarations>(view: string, area: StorageArea, declared: T): StorageKeysGroup<T> {
  refuseUnknownArea(view, area);
  const group: Record<string, StorageKey<unknown>> = {};
  for (const [name, declaration] of Object.entries(declared)) group[name] = StorageKey.of(view, area, name, declaration);
  return group as StorageKeysGroup<T>;
}
