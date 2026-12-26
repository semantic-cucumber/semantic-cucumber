import { describe, expect, it } from 'vitest';
import { ANY_CELL, assertObservedCarries, cellMatches, isAssertMarker, NULL_CELL, refuseNothingObserved } from '../../../src/runtime/fact-checks/row-match';

describe('cellMatches — the type comes from the observed value', () => {
  it('compares numerically when the database returns a number', () => {
    expect(cellMatches('42', 42)).toBe(true);
    expect(cellMatches('42', 7)).toBe(false);
  });

  it('keeps the leading zeros of an identifier when the database returns it as a string', () => {
    // The case that defeated "the scenario states the type": a VARCHAR compares as a string, no quoting needed.
    expect(cellMatches('0017633', '0017633')).toBe(true);
    expect(cellMatches('0017633', '17633')).toBe(false);
  });

  it('compares numerically when the database returns the same identifier as a number', () => {
    expect(cellMatches('0017633', 17633)).toBe(true);
  });

  it('compares as a boolean when the database returns a boolean', () => {
    expect(cellMatches('true', true)).toBe(true);
    expect(cellMatches('false', false)).toBe(true);
    expect(cellMatches('true', false)).toBe(false);
    expect(cellMatches('false', true)).toBe(false);
  });

  it.each(['banana', '', 'flase', '0', 'TRUE'])('takes the cell "%s" for neither boolean', (cell) => {
    expect(cellMatches(cell, false)).toBe(false);
    expect(cellMatches(cell, true)).toBe(false);
  });

  it('compares a JSON column deeply, whatever the key order', () => {
    expect(cellMatches('{"a":1,"b":2}', { b: 2, a: 1 })).toBe(true);
    expect(cellMatches('{"a":1}', { a: 2 })).toBe(false);
  });

  it('does not take a non-JSON cell for an object', () => {
    expect(cellMatches('pas du json', { a: 1 })).toBe(false);
  });
});

describe('cellMatches — NULL as a first-class value', () => {
  it('the <null> sentinel matches a real NULL, never the string "null"', () => {
    expect(cellMatches(NULL_CELL, null)).toBe(true);
    expect(cellMatches(NULL_CELL, undefined)).toBe(true);
    expect(cellMatches(NULL_CELL, 'null')).toBe(false);
  });

  it('an observed NULL matches only the sentinel, not the string "null"', () => {
    expect(cellMatches('null', null)).toBe(false);
    expect(cellMatches('NULL', null)).toBe(false);
  });

  it('when the database stores the string "null", the literal cell "null" matches', () => {
    expect(cellMatches('null', 'null')).toBe(true);
  });
});

describe('cellMatches — <any>: present, any value', () => {
  it('accepts any value, NULL included', () => {
    expect(cellMatches(ANY_CELL, 'x')).toBe(true);
    expect(cellMatches(ANY_CELL, 0)).toBe(true);
    expect(cellMatches(ANY_CELL, null)).toBe(true);
  });
});

describe('cellMatches — an empty cell', () => {
  it('matches only the empty string, never a NULL, an absent value nor a number', () => {
    expect(cellMatches('', '')).toBe(true);
    expect(cellMatches('', null)).toBe(false);
    expect(cellMatches('', undefined)).toBe(false);
    expect(cellMatches('', 0)).toBe(false);
  });
});

describe('the markers the library sets itself', () => {
  it('isAssertMarker rejects what is not a marker', () => {
    expect(isAssertMarker({})).toBe(false);
    expect(isAssertMarker({ assertion: 'other' })).toBe(false);
    expect(isAssertMarker({ assertion: 'match' })).toBe(false);
    expect(isAssertMarker(null)).toBe(false);
  });
});

describe('what a verb written bare asks of what was observed: something is there', () => {
  it('passes on a non-empty collection and throws on an empty one', () => {
    expect(() => refuseNothingObserved([{ id: 'p-1' }])).not.toThrow();
    expect(() => refuseNothingObserved([])).toThrow(/at least one element/);
  });

  it('reads null and undefined as empty, and a bare object as present', () => {
    expect(() => refuseNothingObserved(null)).toThrow(/empty/);
    expect(() => refuseNothingObserved(undefined)).toThrow(/empty/);
    expect(() => refuseNothingObserved({ id: 'p-1' })).not.toThrow();
  });
});

describe('what the library compares itself, with no check written by a step', () => {
  const products = [
    { id: 'p-1', name: 'Blue mug' },
    { id: 'p-2', name: 'Teapot' },
  ];

  it('passes when an observed element carries the expected one, and fails by naming the closest one', () => {
    expect(() => assertObservedCarries(products, { id: 'p-1', name: 'Blue mug' })).not.toThrow();
    expect(() => assertObservedCarries(products, { id: 'p-1', name: 'Red mug' })).toThrow(/name.*expected.*Red mug.*≠.*Blue mug/s);
  });

  it('treats a bare object as a one-element collection', () => {
    expect(() => assertObservedCarries(products[0], { name: 'Blue mug' })).not.toThrow();
    expect(() => assertObservedCarries(products[0], { name: 'Teapot' })).toThrow();
  });
});
