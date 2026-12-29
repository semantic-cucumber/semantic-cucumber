import { createHash } from 'node:crypto';
import type { Observable, ObservableForm } from '../core/system';
import { browserDriver } from '../drivers/driver-registry';
import { KeptNow } from '../core/delta';
import { describedUnreadable } from '../core/unreadable-text';
import { isSensitiveName } from '../core/sensitive-values';
import type { KeptByTheBrowser } from './kept-by-the-browser';
import type { StorageArea } from './browser-client';
import { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/** How a value is kept in the browser, which only stores text. */
export type StorageFormat = 'json' | 'text';

/** A key a browser storage declares, and the type of its value. */
export interface StorageKeyDeclaration<V> {
  readonly key: string;
  readonly format: StorageFormat;
  /** @internal Carries the value type to the key; never set at runtime. */
  readonly value?: V;
}

/**
 * Declares a key of a browser storage, and the type of its value.
 *
 * ```ts
 * keys: { cart: storageKey<CartLine[]>('cart'), theme: storageKey<string>('pref.theme', { format: 'text' }) },
 * ```
 *
 * The value is written and read as JSON; `format: 'text'` keeps a plain text as is. The generic types the value
 * expected; it does not check it.
 */
export function storageKey<V = unknown>(name: string, options: { readonly format?: StorageFormat } = {}): StorageKeyDeclaration<V> {
  return { key: name, format: options.format ?? 'json' };
}

const START_SHOWN = 60;

/**
 * One key of a declared browser storage: written by a `Given`, read by a `Then` as what the browser keeps now, or
 * compared with what it kept at its mark. The fingerprint serves the watch of the writes no phrase checked.
 */
export class StorageKey<V> implements Observable<string, KeptNow<V | undefined> | undefined>, KeptByTheBrowser<V | undefined> {
  readonly [BUILT_BY_SEMANTIC_CUCUMBER] = true as const;

  readonly name: string;
  readonly form: ObservableForm = 'state';
  readonly keptByTheBrowser = true;
  readonly semanticFamily = 'state' as const;

  /** @internal */
  static of<V>(view: string, area: StorageArea, name: string, declaration: StorageKeyDeclaration<V>): StorageKey<V> {
    return new StorageKey<V>(view, area, name, declaration);
  }

  private constructor(
    private readonly view: string,
    private readonly area: StorageArea,
    name: string,
    private readonly declaration: StorageKeyDeclaration<V>,
  ) {
    this.name = `${view}.${name}`;
  }

  async write(value: V): Promise<void> {
    await browserDriver().seedStorageArea(this.area, { [this.declaration.key]: this.encoded(value) });
  }

  /** `undefined` when the browser keeps nothing under the key: an empty value would be one the app never wrote. */
  async read(): Promise<V | undefined> {
    return this.valueOf(await this.stored());
  }

  mark(): Promise<string> {
    return this.fingerprint();
  }

  async since(mark: string): Promise<KeptNow<V | undefined> | undefined> {
    const stored = await this.stored();
    return fingerprintOf(stored) === mark ? undefined : new KeptNow(this.valueOf(stored));
  }

  /** Read raw, never decoded: a value the app keeps in a form the key does not expect still moves it. */
  async fingerprint(): Promise<string> {
    return fingerprintOf(await this.stored());
  }

  private async stored(): Promise<string | undefined> {
    return (await browserDriver().storageArea(this.area))[this.declaration.key];
  }

  private valueOf(stored: string | undefined): V | undefined {
    return stored === undefined ? undefined : this.decoded(stored);
  }

  private encoded(value: V): string {
    return this.declaration.format === 'text' ? String(value) : JSON.stringify(value);
  }

  private decoded(stored: string): V {
    if (this.declaration.format === 'text') return stored as V;
    try {
      return JSON.parse(stored) as V;
    } catch (error) {
      throw new Error(
        `The browser storage "${this.view}" keeps under "${this.declaration.key}" a value that is not JSON. ` +
          `${describedStored(this.declaration.key, stored, error)} Declare the key with { format: 'text' } if the app keeps text there.`,
      );
    }
  }
}

function describedStored(key: string, stored: string, error: unknown): string {
  return isSensitiveName(key) ? 'It is not quoted here, since its key names a secret.' : describedUnreadable(stored, START_SHOWN, error);
}

function fingerprintOf(stored: string | undefined): string {
  return stored === undefined ? 'absent' : `kept:${createHash('sha1').update(stored).digest('hex')}`;
}
