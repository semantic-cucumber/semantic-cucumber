import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

// Inventory played on its two stacks, then one feature alone as the IDE runs it, each run keeping its point.
const inventory = reportMutations('apps/demo-shop/inventory');
const played = inventory.history([
  { stack: 'mysql,kafka' },
  { stack: 'postgres,rabbit' },
  { stack: 'mysql,kafka', feature: 'features/stock/restock.feature' },
]);

beforeAll(() => inventory.play(), 20 * 60_000);
afterAll(() => inventory.cleanUp());

// Values read in the features: 15 scenarios; rabbit plays @migrated only, the 3 of reserve-stock; restock has 5.
const pointOf = (snapshot: { played: { stack: string; tags?: string }; run?: { total: number } }) => ({ stack: snapshot.played.stack, tags: snapshot.played.tags, played: snapshot.run?.total });

describe('the history of a suite played on two stacks', () => {
  it('moves the home along its default stack only', () => {
    expect(played.kept.homeLine.map(pointOf)).toEqual([{ stack: 'mysql + kafka', tags: undefined, played: 15 }]);
  });

  it('keeps the point of the stack that plays part of the suite, saying the tags it plays', () => {
    expect(played.kept.snapshots.filter((snapshot) => snapshot.played.stack === 'postgres + rabbit').map(pointOf)).toEqual([{ stack: 'postgres + rabbit', tags: '@migrated', played: 3 }]);
  });

  it('keeps no point of a run narrowed to one feature, though it writes in a folder of its own', () => {
    expect(played.kept.snapshots.map((snapshot) => snapshot.run?.total).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([3, 15]);
  });
});
