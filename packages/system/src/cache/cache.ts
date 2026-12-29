import type { NamedPartsDelta } from '../core/composite';
import { declaredState } from '../core/declared-state';
import { cacheDriver, DEFAULT_INSTANCE } from '../drivers/driver-registry';
import type { KeyEntry, CacheDriver, CacheValue } from './cache.driver';
import type { StateObservable } from '../core/state';
import type { Observable, ObservedAs, System } from '../core/system';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from '../core/view-declaration';
import type { ViewSettings } from '../core/declared-views';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/**
 * A cache is internal state, not a third party: writing to it is not an outgoing write, unlike a mail or an event, so
 * this family only serves the views (icon, grouping). Declared in one object like a database:
 * `class X extends Systems.Cache.with({ name, keys })`, or `Systems.Cache.create(…)` without behavior.
 */
export abstract class CacheSystem implements System {
  declare readonly name: string;
  declare readonly cache: string;

  readonly family = 'cache';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: CacheDeclaration<KeysDeclarations>) {
    declareView(this, seal, 'Cache', declaration);
  }

  /** The Redis driver, for the view's own setup helpers (`this.driver.set(…)`, `deleteAll`). */
  protected get driver(): CacheDriver {
    return cacheDriver(this.cache, this.name);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Carts extends Systems.Cache.with({ name: 'carts', keys }) {}
   * const carts = Carts.create();
   * ```
   */
  static with<T extends KeysDeclarations>(declaration: CacheDeclaration<T>): DeclaredView<CacheSystem, { readonly keys: KeysGroup<T> }> {
    class Declared extends CacheSystem {
      override readonly name = declaration.name;
      override readonly cache = declaration.cache ?? DEFAULT_INSTANCE;
      readonly keys = declareKeys(this.name, () => this.driver, declaration.keys);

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
   * const carts = Systems.Cache.create({ name: 'carts', keys });
   * ```
   */
  static create<T extends KeysDeclarations>(declaration: CacheDeclaration<T>): CacheSystem & { readonly keys: KeysGroup<T> } {
    return CacheSystem.with(declaration).create();
  }
}

/** What a cache view declares, in one object: its name, its cache instance, its key patterns, what the library does with it. */
export interface CacheDeclaration<T extends KeysDeclarations> extends ViewSettings {
  readonly name: string;
  /** The cache instance of the infra; omitted, the default one. */
  readonly cache?: string;
  readonly keys: T;
}

/** What a key pattern is read from — the port, not Redis. */
export interface KeySource {
  keys<V>(pattern: string): StateObservable<KeyEntry<V>>;
}

/** A key pattern a cache view declares to observe, and the type of its values. */
export interface KeysDeclaration<V = CacheValue> {
  readonly pattern: string;
  /** @internal Carries the value type to the facets; never set at runtime. */
  readonly value?: V;
}

/**
 * Declares an observed key pattern, and the type of its values.
 *
 * ```ts
 * carts: cacheKeys<{ items: string; updatedAt: string }>('cart:*'),
 * ```
 *
 * The generic types the value expected; it does not check it. Redis stores strings only, and the
 * library never guesses a number: decode with `derived`.
 */
export function cacheKeys<V = CacheValue>(pattern: string): KeysDeclaration<V> {
  return { pattern };
}

/** A declared key pattern: the whole, and its three facets — the key is the identity, so all exist. */
export type KeysObservable<V> = ObservedAs<'stored', readonly KeyEntry<V>[], NamedPartsDelta<KeysFacets<V>>> & {
  readonly leaves: readonly Observable<unknown, unknown>[];
} & KeysFacets<V>;

type KeysFacets<V> = {
  readonly created: ObservedAs<'stored', readonly KeyEntry<V>[], KeyEntry<V>[]>;
  readonly updated: ObservedAs<'stored', readonly KeyEntry<V>[], { before: KeyEntry<V>; after: KeyEntry<V> }[]>;
  readonly removed: ObservedAs<'stored', readonly KeyEntry<V>[], KeyEntry<V>[]>;
};

type ValueOf<D> = D extends KeysDeclaration<infer V> ? V : CacheValue;

/** The key patterns a cache view declares, by the name its sentences use. */
export type KeysDeclarations = Record<string, KeysDeclaration<any>>;

export type KeysGroup<T extends KeysDeclarations> = {
  readonly [K in keyof T]: KeysObservable<ValueOf<T[K]>>;
};

/** Builds the facets of the declared key patterns; the source is a thunk, resolved on use. */
function declareKeys<T extends KeysDeclarations>(view: string, source: () => KeySource, declared: T): KeysGroup<T> {
  const group: Record<string, unknown> = {};
  for (const [name, declaration] of Object.entries(declared)) {
    const sliceOf = (): StateObservable<KeyEntry<unknown>> => source().keys(declaration.pattern);
    group[name] = declaredState(`${view}.${name}`, sliceOf, ['created', 'removed', 'updated']);
  }
  return group as KeysGroup<T>;
}
