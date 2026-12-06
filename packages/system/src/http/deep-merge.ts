import { isPlainObject } from '../core/plain-object';

/** What a touch may say of a response: any field at any depth, an array always whole. */
export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { readonly [K in keyof T]?: DeepPartial<T[K]> }
    : T;

/**
 * Objects merged field by field, at any depth; an array replaced, never completed: the most predictable
 * rule, and adding an element stays written with `prev`. A field left `undefined` keeps the base's value.
 */
export function deepMerged<T>(base: T, partial: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(partial)) return partial as T;

  const merged: Record<string, unknown> = { ...base };
  for (const [field, value] of Object.entries(partial)) {
    if (value === undefined) continue;
    merged[field] = field in base ? deepMerged(base[field], value as DeepPartial<unknown>) : value;
  }
  return merged as T;
}
