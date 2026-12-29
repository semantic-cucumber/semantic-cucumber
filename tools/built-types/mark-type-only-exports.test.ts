import { describe, expect, it } from 'vitest';

import { markTypeOnly, typeOnlyExports } from './mark-type-only-exports';

describe('the names an entry exports as types only', () => {
  it('are those of an `export type` statement and of a `type` specifier, under their exported name', () => {
    const entry = "export type { Actor, Human as HumanActor } from './actors';\nexport { Actors, type UseCase } from './actors';";

    expect([...typeOnlyExports(entry)]).toEqual(['Actor', 'HumanActor', 'UseCase']);
  });

  it('leave out a name the entry also exports as a value', () => {
    expect([...typeOnlyExports("export type { Browser } from './types';\nexport { Browser } from './values';")]).toEqual([]);
  });
});

describe('a declaration rewritten for them', () => {
  it('marks each such specifier, and only those not marked already', () => {
    const declaration = "export { Actor, Actors, type HumanActor, Base as UseCase };\nexport { Within, within } from 'x';\nexport type { Duration };";

    expect(markTypeOnly(declaration, new Set(['Actor', 'HumanActor', 'UseCase', 'Within', 'Duration']))).toBe(
      "export { type Actor, Actors, type HumanActor, type Base as UseCase };\nexport { type Within, within } from 'x';\nexport type { Duration };",
    );
  });
});
