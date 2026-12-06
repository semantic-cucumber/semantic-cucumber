import { describe, expect, it } from 'vitest';
import { rowColumns } from '../../../../src/entry-points/lsp/composer/observed-row';
import type { RowTouch } from '../../../../src/model/facts/run/observed-run';

const archived: RowTouch = {
  kind: 'row',
  database: 'default',
  table: 'orders',
  change: 'updated',
  key: { id: '42' },
  before: { id: '42', status: 'OPEN', note: 'gift', updated_at: '2026-10-18T10:00:00.000Z', touched_at: 1760781600000 },
  after: { id: '42', status: 'ARCHIVED', note: 'gift', updated_at: '2026-10-18T10:00:05.000Z', touched_at: 1760781605000 },
};

describe('the columns of an observed row a Then may check', () => {
  it('proposes the key when the step writes it, then the columns the act changed; a timestamp is shown, never proposed', () => {
    expect(rowColumns(archived, 'the order "42" is archived')).toEqual([
      { column: 'id', value: '42', proposed: true },
      { column: 'status', value: 'ARCHIVED', before: 'OPEN', proposed: true },
      { column: 'note', value: 'gift', proposed: false },
      { column: 'updated_at', value: '2026-10-18T10:00:05.000Z', before: '2026-10-18T10:00:00.000Z', proposed: false, reason: 'timestamp' },
      { column: 'touched_at', value: '1760781605000', before: '1760781600000', proposed: false, reason: 'timestamp' },
    ]);
  });

  it('shows a key the step does not write as made by the service, never proposed: another run makes another one', () => {
    const created: RowTouch = { kind: 'row', database: 'default', table: 'checkouts', change: 'created', key: { id: 'c-9f2' }, after: { id: 'c-9f2', customer: 'alice', total: '30' } };

    expect(rowColumns(created, 'a checkout of "alice" is created')).toEqual([
      { column: 'id', value: 'c-9f2', proposed: false, reason: 'generated' },
      { column: 'customer', value: 'alice', proposed: true },
      { column: 'total', value: '30', proposed: false },
    ]);
  });

  it('proposes a row removed by its key alone, its other columns as they were', () => {
    const removed: RowTouch = { kind: 'row', database: 'default', table: 'addresses', change: 'removed', key: { id: 'a-1' }, before: { id: 'a-1', city: 'Lyon' } };

    expect(rowColumns(removed, 'the address "a-1" is removed')).toEqual([
      { column: 'id', value: 'a-1', proposed: true },
      { column: 'city', value: 'Lyon', proposed: false },
    ]);
  });
});
