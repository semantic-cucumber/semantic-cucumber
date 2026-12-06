import { describe, expect, it } from 'vitest';
import { assertionEvidence } from '../../../src/runtime/fact-checks/assertion-evidence';
import { assertObservedCarries } from '../../../src/runtime/fact-checks/row-match';

const table = (...rows: Record<string, string>[]) => ({ hashes: () => rows });

describe('assertionEvidence', () => {
  it('keeps the element that carries what the library compared', () => {
    const rows = [{ title: 'Blue mug' }, { title: 'Teapot' }];
    assertObservedCarries(rows, { title: 'Teapot' });
    expect(assertionEvidence.matchedIn(rows)).toEqual([{ title: 'Teapot' }]);
  });

  it('keeps the rows the DataTable describes, not the whole list', () => {
    const rows = [{ name: 'Alice' }, { name: 'Alister' }, { name: 'Bob' }];
    assertObservedCarries(rows, table({ name: 'Alice' }, { name: 'Alister' }));
    expect(assertionEvidence.matchedIn(rows)).toEqual([{ name: 'Alice' }, { name: 'Alister' }]);
  });

  it('keeps nothing from a comparison that fails', () => {
    const rows = [{ title: 'Blue mug' }];
    expect(() => assertObservedCarries(rows, { title: 'Kettle' })).toThrow();
    expect(assertionEvidence.matchedIn(rows)).toBeUndefined();
  });
});
