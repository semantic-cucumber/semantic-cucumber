import { describe, expect, it } from 'vitest';
import {
  CLOSED_TREE,
  NO_TREE_FILTER,
  treeFiltered,
  treeFollowing,
  treeNodeToggled,
  treePickedIn,
} from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/tree-state';

const placeOrder = { domain: 'orders', place: { useCase: 'Place an order' } };

describe('the state of a scenario tree', () => {
  it('starts closed, on no scenario, unfiltered', () => {
    expect(CLOSED_TREE).toEqual({ open: [], current: null, text: '', actor: '', status: '', pickedInTree: false });
  });

  it('changes only the filters named, and clears them all at once', () => {
    const filtered = treeFiltered(treeFiltered(CLOSED_TREE, { text: 'paid' }), { actor: 'customer', status: 'failed' });

    expect([filtered, treeFiltered(filtered, NO_TREE_FILTER)]).toEqual([
      { ...CLOSED_TREE, text: 'paid', actor: 'customer', status: 'failed' },
      CLOSED_TREE,
    ]);
  });

  it('opens a node closed and closes a node open', () => {
    const opened = treeNodeToggled(CLOSED_TREE, 'd|orders');

    expect([opened.open, treeNodeToggled(opened, 'd|orders').open]).toEqual([['d|orders'], []]);
  });

  it('unfolds down to a scenario reached from elsewhere alone, and keeps what the reader opened for one picked in it', () => {
    const elsewhere = treeNodeToggled(CLOSED_TREE, 'd|payments');

    expect([treeFollowing(elsewhere, 'place:12', placeOrder), treeFollowing(treePickedIn(elsewhere), 'place:12', placeOrder)]).toEqual([
      { ...CLOSED_TREE, open: ['d|orders', 'u|orders|Place an order'], current: 'place:12' },
      { ...CLOSED_TREE, open: ['d|payments'], current: 'place:12' },
    ]);
  });
});
