import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// The stack whose filter plays only part of the suite, where the score counted cases it never played.
const inventory = reportMutations('apps/demo-shop/inventory', { stack: 'postgres,rabbit' });

beforeAll(() => inventory.play(), 20 * 60_000);
afterAll(() => inventory.cleanUp());

describe('a run of a stack narrower than the default one', () => {
  it('says it played the share of its stack, and keeps the figures of the whole suite: they tell how far its migration has come', () => {
    expect(inventory.report.execution?.suitePlayed).toBe('narrowerStack');
    expect(inventory.report.playedPart).toBeUndefined();
  });
});

// The findings of 088: these fail until it fixes them.
describe('what the report once got wrong', () => {
  it('counts the cases the run proved, and tells those written but not played on the stack', () => {
    // postgres has no filter, rabbit keeps @migrated: combined in `and`, only the 3 @migrated scenarios of reserve-stock play;
    // read-stock and restock are not tagged, so none of their scenarios plays here.
    // Expected cases over the whole suite, no path param, notFound only where a scenario asserts a 404, a 400 no expected case:
    // Reserve the stock of an order 3/3 written: nominal (played), unauthenticated, forbidden (reservation-access, not played).
    // Release the stock of an order 3/3 written: nominal, unauthenticated, forbidden (release-stock, not played).
    // Read the stock of products 1/1 written, public: nominal (read-stock, not played).
    // Restock a product 3/4 written: nominal (Will), forbidden (internal service 403), notFound (Will 404, restock.feature:37), not played; unauthenticated not written.
    // No event received. Covered 1 (reserve nominal), total 11, written 10, not played 9, none failed.
    expect(inventory.everywhere).toShowScore({ coveredCases: 1, totalCases: 11, writtenCases: 10, notPlayedCases: 9, failedCases: 0 });
  });
});
