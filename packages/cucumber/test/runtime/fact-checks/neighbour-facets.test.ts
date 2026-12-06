import { describe, expect, it } from 'vitest';
import { withNeighbours } from '../../../src/runtime/fact-checks/neighbour-facets';

const failure = () => new Error('Expected: 1 row created, but no row was observed.');
const update = { name: 'db:orders.orderHistory.updated', delta: [{ before: { accountId: '002' }, after: { accountId: '001' } }] };

describe('a failing facet phrase', () => {
  it('shows what the other facets of its table saw during the When', () => {
    const error = withNeighbours(failure(), 'db:orders.orderHistory.created', [update]) as Error;

    expect(error.message).toContain('no row was observed.\nIn the same table, during this When:');
    expect(error.message).toContain('db:orders.orderHistory.updated: [{"before":{"accountId":"002"},"after":{"accountId":"001"}}]');
  });

  it('explains that a key deleted then inserted is an update, when it expected a creation', () => {
    const error = withNeighbours(failure(), 'db:orders.orderHistory.created', [update]) as Error;

    expect(error.message).toContain('deleting then inserting it reads as an update');
  });

  it('leaves the key out when the neighbour that moved is no update', () => {
    const removal = { name: 'db:orders.orderHistory.removed', delta: [{ warehouseId: 'w' }] };

    expect((withNeighbours(failure(), 'db:orders.orderHistory.created', [removal]) as Error).message).not.toContain('reads as an update');
  });

  it('explains that a row absent before the When is a creation, when it expected an update', () => {
    const creation = { name: 'db:orders.orders.created', delta: [{ id: 'o-1', status: 'AWAITING_STOCK' }] };

    const error = withNeighbours(failure(), 'db:orders.orders.updated', [creation]) as Error;

    expect(error.message).toContain('A row absent before the When and present after it reads as a creation');
  });

  it('leaves the creation out when the neighbour that moved is no creation', () => {
    const removal = { name: 'db:orders.orders.removed', delta: [{ id: 'o-1' }] };

    expect((withNeighbours(failure(), 'db:orders.orders.updated', [removal]) as Error).message).not.toContain('reads as a creation');
  });

  it('keeps the failure as it was when no neighbour moved', () => {
    expect((withNeighbours(failure(), 'db:orders.orderHistory.created', []) as Error).message).toBe('Expected: 1 row created, but no row was observed.');
  });
});
