import { describe, expect, it } from 'vitest';
import { diffRows } from '../../src/core/row-diff';

const byId = (row: { id: number }) => String(row.id);

describe('diffRows', () => {
  it('returns what the act created', () => {
    const delta = diffRows([{ id: 1 }], [{ id: 1 }, { id: 2 }], byId);

    expect(delta.created).toEqual([{ id: 2 }]);
    expect(delta.removed).toEqual([]);
  });

  it('returns what the act removed', () => {
    const delta = diffRows([{ id: 1 }, { id: 2 }], [{ id: 2 }], byId);

    expect(delta.removed).toEqual([{ id: 1 }]);
    expect(delta.created).toEqual([]);
  });

  // An act that removes as much as it creates is not an act without effect: a delta reduced to a count would say so.
  it('separates creation from removal when both happen', () => {
    const delta = diffRows([{ id: 1 }], [{ id: 2 }], byId);

    expect(delta.created).toEqual([{ id: 2 }]);
    expect(delta.removed).toEqual([{ id: 1 }]);
  });

  // A table without a primary key read by SELECT * produces them regularly.
  it('counts duplicates one by one', () => {
    const before = [{ id: 1 }, { id: 1 }, { id: 1 }];
    const after = [{ id: 1 }, { id: 1 }, { id: 1 }, { id: 1 }, { id: 1 }];

    const delta = diffRows(before, after, byId);

    expect(delta.created).toHaveLength(2);
    expect(delta.removed).toHaveLength(0);
  });

  it('sees nothing when nothing moves', () => {
    const delta = diffRows([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 1 }], byId);

    expect(delta).toEqual({ created: [], updated: [], removed: [] });
  });

  // Identity decides what "the same row" is: by content, an update is a removal plus a creation; by key, it is an
  // update. Before this field, by key, it was nothing: the delta was empty and `none()` passed on an UPDATE.
  it('tells what an updated row became, according to identity', () => {
    const before = [{ id: 1, statut: 'ouverte' }];
    const after = [{ id: 1, statut: 'fermée' }];

    const byContent = diffRows(before, after, (row) => JSON.stringify(row));

    expect(byContent.created).toHaveLength(1);
    expect(byContent.removed).toHaveLength(1);
    expect(byContent.updated).toEqual([]);

    expect(diffRows(before, after, byId)).toEqual({
      created: [],
      updated: [{ before: { id: 1, statut: 'ouverte' }, after: { id: 1, statut: 'fermée' } }],
      removed: [],
    });
  });

  // Rows pair one by one, and two identical rows are not an update.
  it('does not invent an update between identical rows', () => {
    const delta = diffRows([{ id: 1 }, { id: 1 }], [{ id: 1 }, { id: 1 }, { id: 1 }], byId);

    expect(delta.created).toHaveLength(1);
    expect(delta.updated).toEqual([]);
    expect(delta.removed).toEqual([]);
  });
});
