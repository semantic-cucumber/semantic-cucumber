// Symbol.for, so that a value built by another copy of this package is recognised too.
export const BUILT_BY_SEMANTIC_CUCUMBER: unique symbol = Symbol.for('@semantic-cucumber/built-by-the-library');

/** Carried by everything a check may read: an object written by hand is watched, reset and shown by nobody. */
export interface BuiltBySemanticCucumber {
  readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;
}

export function isBuiltBySemanticCucumber(value: unknown): value is BuiltBySemanticCucumber {
  return typeof value === 'object' && value !== null && (value as Partial<BuiltBySemanticCucumber>)[BUILT_BY_SEMANTIC_CUCUMBER] === true;
}
