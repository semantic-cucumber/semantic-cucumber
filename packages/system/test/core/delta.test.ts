import { describe, expect, it } from 'vitest';
import { countOf, entriesOf, hasMoved, assertNoChange } from '../../src/core/delta';

describe('countOf', () => {
  it('counts the entries of a journal', () => {
    expect(countOf([])).toBe(0);
    expect(countOf(['a', 'b'])).toBe(2);
  });

  it('counts the creations, updates and removals of a state', () => {
    expect(countOf({ created: [], updated: [], removed: [] })).toBe(0);
    expect(countOf({ created: [1], updated: [{ before: 4, after: 5 }], removed: [2, 3] })).toBe(4);
  });

  // A third-party system returns whatever it wants: concluding "nothing" on an unknown shape would be a claim.
  it('draws no conclusion on a shape it does not recognize', () => {
    expect(countOf({ quelque: 'chose' })).toBe(-1);
    expect(countOf(undefined)).toBe(0);
  });
});

describe('entriesOf', () => {
  it('returns the entries of a journal as they are', () => {
    expect(entriesOf(['a', 'b'])).toEqual(['a', 'b']);
    expect(entriesOf([])).toEqual([]);
  });

  // Lets a sentence speak of the whole mailbox without knowing it has parts.
  it('flattens the leaves of a composite, recursively', () => {
    expect(entriesOf({ byLeaf: { 'mail:report': ['a'], 'mail:share': ['b', 'c'] } })).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(entriesOf({ byLeaf: { tout: { byLeaf: { feuille: ['x'] } } } })).toEqual(['x']);
  });

  it('returns no entry when nothing moved', () => {
    expect(entriesOf(undefined)).toEqual([]);
  });

  // An empty list would say nothing happened: a check written on it would pass while rows were created.
  it("refuses a state's delta, naming the rows to read instead", () => {
    expect(() => entriesOf({ created: [1], updated: [], removed: [] })).toThrow(
      "entriesOf reads a log, such as calls or messages: a state's delta has no entries. Read its created, updated and removed rows.",
    );
  });

  it('refuses a composite one of whose parts is a state, rather than leave that part out', () => {
    expect(() => entriesOf({ byLeaf: { 'mail:outbox': ['a'], 'db:orders': { created: [1], updated: [], removed: [] } } })).toThrow(
      "entriesOf reads a log, such as calls or messages: a state's delta has no entries. Read its created, updated and removed rows.",
    );
  });

  // A third-party system returns what it wants: an empty list would claim nothing happened.
  it('refuses a shape it does not recognize', () => {
    expect(() => entriesOf({ quelque: 'chose' })).toThrow(
      'entriesOf reads a log, such as calls or messages, or a composite of logs: it cannot read {"quelque":"chose"}.',
    );
  });
});

describe('hasMoved', () => {
  it('follows from the count', () => {
    expect(hasMoved([])).toBe(false);
    expect(hasMoved(['a'])).toBe(true);
    expect(hasMoved({ created: [], updated: [], removed: [] })).toBe(false);
  });

  // Concluding "nothing" on an unreadable shape would be a claim, which the closing check must never make.
  it('counts an unknown shape as a movement', () => {
    expect(hasMoved({ quelque: 'chose' })).toBe(true);
  });
});

describe('assertNoChange', () => {
  // A combinator: it returns the callback one would write by hand, and the operation signature does not change.
  it('accepts an empty delta, whatever its shape', () => {
    expect(() => assertNoChange([])).not.toThrow();
    expect(() => assertNoChange({ created: [], updated: [], removed: [] })).not.toThrow();
  });

  it('says how many it found, and what', () => {
    expect(() => assertNoChange(['un courriel'])).toThrowError(
      /Expected: nothing during this When\. Found: 1 — \["un courriel"\]/,
    );
  });

  it('writes the rows it found without their secrets', () => {
    const unexpected = () => assertNoChange({ created: [{ email: 'alice@demo-shop.test', password_hash: 'h-1' }], updated: [], removed: [] });

    expect(unexpected).toThrowError('{"email":"alice@demo-shop.test","password_hash":"<redacted>"}');
  });

  it('also reads the shape of a state', () => {
    expect(() => assertNoChange({ created: [{ id: 1 }], updated: [], removed: [] })).toThrowError(
      /1 creation\(s\)/,
    );
  });

  it('names the table of a composite and the row that appeared, instead of a "Found: 1 — ."', () => {
    const delta = {
      byLeaf: {
        'db:stock.stockEntry': { created: [{ warehouseId: 'w-1' }], updated: [], removed: [] },
        'db:stock.audit': { created: [], updated: [], removed: [] },
      },
    };

    expect(() => assertNoChange(delta)).toThrowError(
      'Expected: nothing during this When. Found: 1 — db:stock.stockEntry: 1 creation(s) [{"warehouseId":"w-1"}].',
    );
  });

  it('also lists the updated and removed rows', () => {
    expect(() =>
      assertNoChange({ created: [], updated: [{ before: { n: 1 }, after: { n: 2 } }], removed: [{ id: 7 }] }),
    ).toThrowError(/1 update\(s\) \[\{"before":\{"n":1\},"after":\{"n":2\}\}\], 1 removal\(s\) \[\{"id":7\}\]/);
  });

  it('says how many rows are not shown', () => {
    const created = [1, 2, 3, 4, 5].map((id) => ({ id }));
    expect(() => assertNoChange({ created, updated: [], removed: [] })).toThrowError(/and 2 more/);
  });

  it('shows only the first entries of a large delta', () => {
    const message = (() => {
      try {
        assertNoChange([1, 2, 3, 4, 5]);
        return '';
      } catch (e) {
        return (e as Error).message;
      }
    })();

    expect(message).toContain('Found: 5');
    expect(message).toContain('[1,2,3]');
    expect(message).not.toContain('4');
  });

  it('reports an unknown shape rather than counting it', () => {
    expect(() => assertNoChange({ quelque: 'chose' })).toThrowError(/The system returned/);
  });
});
