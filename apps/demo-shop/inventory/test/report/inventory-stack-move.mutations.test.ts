import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';
import { backWaysForwardShown, guidanceItemsShown } from '../../../../../tools/report-mutations/ways-forward';

// The move to postgres and rabbit measured: every scenario played, each marked or not by @migrated, the one tag of the
// stack (semantic-cucumber.json; postgres adds none). Derived from the sources alone by a neutral agent: only the three
// scenarios of reserve-stock.feature are marked (l.12, 21, 30), and nothing in the service nor in the steps is bound to
// mysql or kafka (stock-store-factory.ts and event-publisher-factory.ts pick postgres and rabbit by the URL), so the
// twelve others already pass there.
const inventory = reportMutations('apps/demo-shop/inventory', { stack: 'postgres,rabbit', allScenarios: true });

// A scenario already marked migrated, made to fail: what was migrated broke.
const migratedBroken = inventory.mutate('Enough units are available, the order is confirmed').replacing('the internal service receives 200', 'Then the internal service receives 201').failing().alone();

beforeAll(() => inventory.play(), 20 * 60_000);
afterAll(() => inventory.cleanUp());

describe('the call to action of the home, while the suite moves to another stack', () => {
  it('says the twelve scenarios not marked yet pass already on the new stack, and names them on its sheet', () => {
    expect(backWaysForwardShown(inventory.report)).toContainEqual({ kind: 'migrationReady', count: 12 });
    expect(guidanceItemsShown(inventory.report, 'migrationReady').map((item) => item.label)).toEqual([
      'A service not allowed to reserve cannot release stock either',
      'A service not allowed to reserve is refused',
      'A service without credentials cannot release stock',
      'A service without credentials is not recognised',
      'A visitor reads the stock of two products',
      'An invalid release is refused',
      'An unknown product cannot be restocked',
      'Only the warehouse restocks',
      'The units of a cancelled order go back on the shelf',
      'The warehouse announces the next delivery',
      'Units added to a product still in stock are not announced',
      'Units come back to a product out of stock',
    ]);
  });

  it('asks first to repair a scenario marked migrated that fails on the new stack, and names it on its sheet', () => {
    const { model, scenario } = migratedBroken.inRuns()[0]!.mutant;

    expect(backWaysForwardShown(model)[0]).toEqual({ kind: 'migrationBroken', count: 1 });
    expect(guidanceItemsShown(model, 'migrationBroken').map((item) => item.label)).toEqual([scenario]);
  });
});
