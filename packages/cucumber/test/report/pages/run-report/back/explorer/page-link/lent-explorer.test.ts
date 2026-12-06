import { describe, expect, it } from 'vitest';
import { startExplorerOf } from '../../../../../../../src/report/pages/run-report/back/explorer/page-link/lent-explorer';

const scenario = (key: string, actions: string[], events: string[] = []) => ({
  key,
  feature: `features/${key.split(':')[0]}`,
  scenario: key,
  label: key,
  domain: 'orders',
  actions,
  events,
  actors: [],
  inputs: [],
  effects: [],
});
const placeOrder = scenario('orders/place.feature:12|Place', ['Place an order']);
const cancelOrder = scenario('orders/cancel.feature:4|Cancel', ['Cancel an order']);
const onPayment = scenario('orders/paid.feature:5|Paid', [], ['payment.done']);

const model = () => ({
  scenarios: [placeOrder, cancelOrder, onPayment],
  actions: [
    { name: 'Place an order', domain: 'orders', constant: 'placeOrder' },
    { name: 'Cancel an order', domain: 'orders', constant: 'cancelOrder' },
  ],
  events: [{ id: 'payment.done' }],
  actorKinds: {},
  execution: {
    byScenario: {
      [placeOrder.key]: { status: 'passed', silentEffects: [{ family: 'database' }] },
      [cancelOrder.key]: { status: 'failed', silentEffects: [{ family: 'database' }] },
    },
  },
});

describe('the explorer the page starts with', () => {
  it('shows the first action of the first domain, in the Box', () => {
    const { state } = startExplorerOf(model(), []);

    expect([state().source, state().viewMode]).toEqual([{ kind: 'action', name: 'Cancel an order' }, 'box']);
  });

  it('counts as unverified what a passed scenario left unchecked, never what a failed one did not reach', () => {
    const { pickerInput } = startExplorerOf(model(), []);

    expect([pickerInput.hasUnverified(placeOrder), pickerInput.hasUnverified(cancelOrder)]).toEqual([true, false]);
  });

  it('knows each event another service sends once', () => {
    const { pickerInput } = startExplorerOf(model(), [{ eventId: 'payment.done' }, { eventId: 'payment.done' }]);

    expect(pickerInput.linkedEventIds).toEqual(['payment.done']);
  });
});

describe('the explorer the page drives', () => {
  it('lists the scenarios of the source picked, kept to the nature chosen', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.pick({ kind: 'action', name: 'Place an order' });
    const placed = explorer.scenarios();
    explorer.filterBy('event');

    expect([placed, explorer.state().source, explorer.scenarios()]).toEqual([[placeOrder], { kind: 'event', id: 'payment.done' }, [onPayment]]);
  });

  it('shows the scenario chosen among those of its source, none when the source has none', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.pick({ kind: 'event', id: 'payment.done' });
    const shown = explorer.shown();
    explorer.pick({ kind: 'event', id: 'order.lost' });

    expect([shown, explorer.shown()]).toEqual([onPayment, undefined]);
  });

  it('lends its source to a part borrowing its Box, and shows the scenario lent', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.lend({ kind: 'pinned', scenario: cancelOrder, name: 'Cancel an order' });

    expect([explorer.state().lent, explorer.shown()]).toEqual([true, cancelOrder]);
  });

  it('lends no scenario to a part borrowing its Box that has none to show', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.lend({ kind: 'none' });

    expect([explorer.state().lent, explorer.scenarios(), explorer.shown()]).toEqual([true, [], undefined]);
  });

  it('shows the scenario at the rank chosen', () => {
    const explorer = startExplorerOf(model(), []);
    explorer.pick({ kind: 'rich' });

    explorer.choose(1);

    expect(explorer.shown()).toBe(explorer.scenarios()[1]);
  });

  it('chooses a scenario, a view, the Box of one scenario, and comes back to a state it kept', () => {
    const explorer = startExplorerOf(model(), []);
    const kept = explorer.state();

    explorer.choose(1);
    explorer.view('sequence');
    explorer.showBoxFor(placeOrder.key);
    const changed = explorer.state();
    explorer.restore(kept);

    expect([changed.chosen, changed.viewMode, changed.boxShownFor, { ...explorer.state(), shown: kept.shown }]).toEqual([1, 'sequence', placeOrder.key, kept]);
  });

  it('opens and filters its tree, and unfolds it down to the use case of the scenario it follows', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.toggleNode('d|payments');
    explorer.filterTree({ text: 'paid' });
    explorer.filterTree({ status: 'failed' });
    explorer.followInTree(placeOrder.key);

    expect(explorer.state().tree).toEqual({ open: ['d|orders', 'u|orders|Place an order'], current: placeOrder.key, text: 'paid', actor: '', status: 'failed', pickedInTree: false });
  });

  it('unfolds a scenario that plays no declared use case down to the group it is judged to sit in', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.followInTree(onPayment.key);

    expect(explorer.state().tree.open).toEqual(['d|orders', 'g|orders|otherScenarios']);
  });

  it('keeps what the reader opened in the tree for a scenario picked there', () => {
    const explorer = startExplorerOf(model(), []);
    explorer.toggleNode('d|orders');

    explorer.pickInTree({ kind: 'pinned', scenario: cancelOrder, name: 'Cancel an order' });
    explorer.followInTree(cancelOrder.key);

    expect(explorer.state().tree.open).toEqual(['d|orders']);
  });

  it('remembers the frame a replay starts from, and forgets it', () => {
    const explorer = startExplorerOf(model(), []);

    explorer.replayFrom({ scenario: placeOrder.key, frame: 3 });
    const remembered = explorer.state().replayFrom;
    explorer.replayFrom(null);

    expect([remembered, explorer.state().replayFrom]).toEqual([{ scenario: placeOrder.key, frame: 3 }, null]);
  });

  it('varies a scenario by a way or by a stack of the run, and finds the scenario it varies', () => {
    const explorer = startExplorerOf({ ...model(), execution: { ...model().execution, matrix: { stacks: ['postgres', 'mysql'] } } }, []);

    const viaWay = explorer.asWay(placeOrder, 'quick buy');
    const onMysql = explorer.onStack(placeOrder, 'mysql');

    expect([viaWay.key, onMysql.key, explorer.onStack(placeOrder, 'postgres'), explorer.referenceOf(onMysql)]).toEqual([
      `${placeOrder.key} · via quick buy`,
      `${placeOrder.key} · on mysql`,
      placeOrder,
      placeOrder,
    ]);
  });

  it('follows an address, saying what it names that the report lacks, and writes the address of what it shows', () => {
    const explorer = startExplorerOf(model(), []);

    const misses = explorer.followAddress({ scenario: 'orders/place.feature:12', event: 'order.lost' });
    const address = explorer.addressOf(explorer.scenarios()[0], { front: false, hasReplay: false });

    expect([misses, address]).toEqual([['order.lost'], { explore: 'scenario', scenario: 'orders/place.feature:12', view: 'box' }]);
  });

  it('draws its scenario anew at each gesture that shows one, never at a gesture on its tree or on the replay', () => {
    const explorer = startExplorerOf(model(), []);
    const drawings = () => explorer.state().shown;
    const counted: number[] = [];
    const after = (gesture: () => unknown) => {
      const before = drawings();
      gesture();
      counted.push(drawings() - before);
    };
    const kept = explorer.state();

    after(() => explorer.pick({ kind: 'rich' }));
    after(() => explorer.choose(1));
    after(() => explorer.filterBy('event'));
    after(() => explorer.view('sequence'));
    after(() => explorer.showBoxFor(placeOrder.key));
    after(() => explorer.lend({ kind: 'pinned', scenario: cancelOrder, name: 'Cancel an order' }));
    after(() => explorer.pickInTree({ kind: 'pinned', scenario: placeOrder, name: 'Place an order' }));
    after(() => explorer.restore(kept));
    after(() => explorer.followAddress({ view: 'box' }));
    after(() => explorer.toggleNode('d|orders'));
    after(() => explorer.filterTree({ text: 'paid' }));
    after(() => explorer.followInTree(onPayment.key));
    after(() => explorer.replayFrom({ scenario: placeOrder.key, frame: 2 }));

    expect(counted).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0]);
  });

  it('unfolds its tree down to the scenario it shows while it heads its Box, not to a scenario lent elsewhere', () => {
    let headsItsBox = true;
    const explorer = startExplorerOf(model(), [], () => headsItsBox);

    explorer.pick({ kind: 'action', name: 'Place an order' });
    const followed = explorer.state().tree.current;
    headsItsBox = false;
    explorer.lend({ kind: 'pinned', scenario: cancelOrder, name: 'Cancel an order' });

    expect([followed, explorer.state().tree.current]).toEqual([placeOrder.key, placeOrder.key]);
  });

  it('follows the scenario shown in the same change that shows it, its parts told once', () => {
    const explorer = startExplorerOf(model(), [], () => true);
    const told: unknown[] = [];
    explorer.subscribe((state) => told.push(state.tree.current));

    explorer.pick({ kind: 'action', name: 'Place an order' });

    expect(told).toEqual([placeOrder.key]);
  });

  it('shows the view of the explorer asked, the use cases for one the report does not offer, without drawing its scenario again', () => {
    const offered = startExplorerOf({ ...model(), events: [{ id: 'payment.done', producers: [] }] } as never, []);
    const bare = startExplorerOf({ ...model(), events: [], pages: [{ kind: 'page', route: '/cart' }] } as never, []);

    offered.explore('events');
    bare.explore('events');
    const withoutEvents = bare.state().explore;
    bare.explore('systems');
    bare.explore('incomplete');

    expect([offered.state().explore, withoutEvents, bare.state().explore, offered.state().shown]).toEqual(['events', 'actions', 'actions', 0]);
  });

  it('unfolds its tree at its start down to the scenario it shows first, while it heads its Box', () => {
    const headed = startExplorerOf(model(), [], () => true);
    const elsewhere = startExplorerOf(model(), [], () => false);

    expect([headed.state().tree.current, headed.state().tree.open, elsewhere.state().tree.current]).toEqual([
      cancelOrder.key,
      ['d|orders', 'u|orders|Cancel an order'],
      null,
    ]);
  });
});
