import { describe, expect, it } from 'vitest';
import { domainNodeOf, useCaseNodeOf } from '../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/scenario-tree';
import {
  explorerAddressOf,
  explorerStateAt,
  explorerStateOf,
  withBoxShownFor,
  withFilter,
  withLentSource,
  withPickedInTree,
  withScenarioChosen,
  withExplore,
  withShownAgain,
  withSource,
  withTreeFollowing,
  withTreeNodeToggled,
  withTreeFilter,
  withView,
  type ExplorerReading,
} from '../../../../../../../src/report/pages/run-report/back/explorer/store/explorer-state';
import { scenarioAsWay, scenarioOnStack } from '../../../../../../../src/report/pages/run-report/back/explorer/store/scenario-variants';
import type { ScenarioPicker } from '../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/pickers/scenario-reach';

const scenario = (key: string, label: string, actions: string[], events: string[] = []) => ({
  key,
  feature: `features/${key.split('|')[0]!.split(':')[0]}`,
  scenario: label,
  label,
  actions,
  events,
  ways: [{ way: 'quick buy', journey: [] }],
});
const placeOrder = scenario('orders/place.feature:12|Place an order', 'place an order', ['Place an order']);
const placeTwice = scenario('orders/place.feature:30|Place it twice', 'place it twice', ['Place an order']);
const onPayment = scenario('orders/paid.feature:5|Mark it paid', '[payments.PaymentDone]: mark it paid', [], ['payment.done']);
const SCENARIOS = [placeOrder, placeTwice, onPayment];
type Scenario = (typeof SCENARIOS)[number];

const PICKER: ScenarioPicker<Scenario> = {
  actionsByDomain: [{ domain: 'orders', actions: ['Place an order'] }],
  untriggered: [],
  events: ['payment.done'],
  richest: [],
  toPolish: [],
  withPaths: [],
  anyUnverified: false,
  offersKindFilter: true,
};

const READING: ExplorerReading<Scenario> = {
  scenarios: SCENARIOS,
  eventIds: ['payment.done'],
  scenariosOf: (source) =>
    source.kind === 'event'
      ? SCENARIOS.filter((one) => one.events.includes(source.id))
      : source.kind === 'pinned'
        ? [source.scenario]
        : SCENARIOS.filter((one) => source.kind === 'action' && one.actions.includes(source.name)),
  waysOf: (one) => one.ways.map((way) => way.way),
  stacks: ['postgres', 'mysql'],
};

const atStart = () => explorerStateOf<Scenario>({ kind: 'action', name: 'Place an order' }, 'box');

describe('the state of the explorer', () => {
  it('starts on its first scenario, the Box shown, the tree closed', () => {
    expect(atStart()).toEqual({
      source: { kind: 'action', name: 'Place an order' },
      filter: 'all',
      chosen: 0,
      viewMode: 'box',
      boxShownFor: null,
      tree: { open: [], current: null, text: '', actor: '', status: '', pickedInTree: false },
      replayFrom: null,
      lent: false,
      shown: 0,
      explore: 'actions',
    });
  });

  it('shows the view of the explorer asked, its scenario left as it was', () => {
    expect(withExplore(atStart(), 'events')).toEqual({ ...atStart(), explore: 'events' });
  });

  it('counts each time the reader asks for a scenario, its views drawn anew each time', () => {
    expect(withShownAgain(withShownAgain(atStart())).shown).toBe(2);
  });

  it('comes back to the first scenario of a source picked', () => {
    const state = withSource(withScenarioChosen(atStart(), 1), { kind: 'event', id: 'payment.done' });

    expect([state.source, state.chosen]).toEqual([{ kind: 'event', id: 'payment.done' }, 0]);
  });

  it("marks a source lent to a part borrowing the explorer's Box, on its first scenario", () => {
    const state = withLentSource(withScenarioChosen(atStart(), 1), { kind: 'pinned', scenario: placeTwice, name: 'Place an order' });

    expect([state.source, state.chosen, state.lent]).toEqual([{ kind: 'pinned', scenario: placeTwice, name: 'Place an order' }, 0, true]);
  });

  it('takes the source back as its own when the reader picks a source, a scenario or a nature', () => {
    const lent = withLentSource(atStart(), { kind: 'pinned', scenario: placeTwice, name: 'Place an order' });

    expect([
      withSource(lent, { kind: 'rich' }).lent,
      withScenarioChosen(lent, 0).lent,
      withFilter(lent, 'event', PICKER).lent,
      withView(lent, 'sequence').lent,
    ]).toEqual([false, false, false, true]);
  });

  it('resets the source on the first event of the corpus when the reader keeps only the scenarios an event triggers', () => {
    const state = withFilter(withScenarioChosen(atStart(), 1), 'event', PICKER);

    expect([state.filter, state.source, state.chosen]).toEqual(['event', { kind: 'event', id: 'payment.done' }, 0]);
  });

  it('resets the source on the first action when the reader keeps only the scenarios that answer codes', () => {
    const state = withFilter(withSource(atStart(), { kind: 'event', id: 'payment.done' }), 'http', PICKER);

    expect([state.filter, state.source]).toEqual(['http', { kind: 'action', name: 'Place an order' }]);
  });

  it('keeps everything when the reader clicks the nature already chosen', () => {
    const chosen = withScenarioChosen(atStart(), 1);

    expect(withFilter(chosen, 'all', PICKER)).toBe(chosen);
  });

  it('forgets the Box asked for one scenario when the reader chooses a view, and remembers it when asked', () => {
    const asked = withBoxShownFor(withView(atStart(), 'sequence'), placeOrder.key);

    expect([asked.viewMode, asked.boxShownFor]).toEqual(['sequence', placeOrder.key]);
    expect(withView(asked, 'replay').boxShownFor).toBeNull();
  });
});

describe('the tree of the explorer', () => {
  it('opens a node closed and closes a node open', () => {
    const opened = withTreeNodeToggled(atStart(), domainNodeOf('orders'));

    expect(opened.tree.open).toEqual(['d|orders']);
    expect(withTreeNodeToggled(opened, 'd|orders').tree.open).toEqual([]);
  });

  it('names a node by its domain and its use case, or by its domain and the group it holds', () => {
    expect([useCaseNodeOf('orders', { useCase: 'Place an order' }), useCaseNodeOf('orders', { group: 'noUseCase' })]).toEqual(['u|orders|Place an order', 'g|orders|noUseCase']);
  });

  it('keeps the text, the actor and the run result the reader filters it by, each changed alone', () => {
    const filtered = withTreeFilter(withTreeFilter(atStart(), { text: 'paid' }), { actor: 'customer' });

    expect([filtered.tree.text, filtered.tree.actor, filtered.tree.status]).toEqual(['paid', 'customer', '']);
  });

  it('unfolds down to a scenario reached from elsewhere, and to it alone', () => {
    const elsewhere = withTreeNodeToggled(atStart(), domainNodeOf('payments'));

    const followed = withTreeFollowing(elsewhere, placeOrder.key, { domain: 'orders', place: { useCase: 'Place an order' } });

    expect(followed.tree).toEqual({ open: ['d|orders', 'u|orders|Place an order'], current: placeOrder.key, text: '', actor: '', status: '', pickedInTree: false });
  });

  it('keeps what the reader opened when the scenario was picked in the tree itself', () => {
    const opened = withTreeNodeToggled(withTreeNodeToggled(atStart(), domainNodeOf('payments')), domainNodeOf('orders'));
    const picked = withPickedInTree(opened, { kind: 'pinned', scenario: placeTwice, name: 'Place an order' });

    const followed = withTreeFollowing(picked, placeTwice.key, { domain: 'orders', place: { useCase: 'Place an order' } });

    expect([picked.source, followed.tree]).toEqual([
      { kind: 'pinned', scenario: placeTwice, name: 'Place an order' },
      { open: ['d|payments', 'd|orders'], current: placeTwice.key, text: '', actor: '', status: '', pickedInTree: false },
    ]);
  });

  it('changes nothing when the scenario followed is the one it already marks', () => {
    const followed = withTreeFollowing(atStart(), placeOrder.key, { domain: 'orders', place: { useCase: 'Place an order' } });

    expect(withTreeFollowing(followed, placeOrder.key, undefined)).toBe(followed);
  });

  it('closes everything for a scenario it does not hold', () => {
    const opened = withTreeNodeToggled(atStart(), domainNodeOf('orders'));

    expect(withTreeFollowing(opened, 'elsewhere.feature:1|Lost', undefined).tree.open).toEqual([]);
  });
});

describe('the address the explorer writes', () => {
  const front = { front: false, hasReplay: false };

  it('names the scenario shown and the view drawn', () => {
    expect(explorerAddressOf(atStart(), placeOrder, front)).toEqual({ explore: 'scenario', scenario: 'orders/place.feature:12', view: 'box' });
  });

  it('names the event the scenarios come from, then the scenario', () => {
    const state = withScenarioChosen(withSource(atStart(), { kind: 'event', id: 'payment.done' }), 0);

    expect(explorerAddressOf(state, onPayment, front)).toEqual({ explore: 'scenario', event: 'payment.done', scenario: 'orders/paid.feature:5', view: 'box' });
  });

  it('names the scenario a way or a stack varies, then the way or the stack', () => {
    expect(explorerAddressOf(atStart(), scenarioAsWay(placeOrder, 'quick buy'), front)).toEqual({
      explore: 'scenario',
      scenario: 'orders/place.feature:12',
      way: 'quick buy',
      view: 'box',
    });
    expect(explorerAddressOf(atStart(), scenarioOnStack(placeOrder, 'mysql', ['postgres', 'mysql']), front)).toEqual({
      explore: 'scenario',
      scenario: 'orders/place.feature:12',
      stack: 'mysql',
      view: 'box',
    });
  });

  it('writes the Box for a replay the scenario lacks, and for the scenario whose Box the reader asked for', () => {
    expect(explorerAddressOf(withView(atStart(), 'replay'), placeOrder, front).view).toBe('box');
    expect(explorerAddressOf(withBoxShownFor(withView(atStart(), 'sequence'), placeOrder.key), placeOrder, front).view).toBe('box');
    expect(explorerAddressOf(withView(atStart(), 'replay'), placeOrder, { front: true, hasReplay: true }).view).toBe('replay');
  });

  it('names only the explorer when no scenario is shown', () => {
    expect(explorerAddressOf(atStart(), undefined, front)).toEqual({ explore: 'scenario' });
  });
});

describe('the explorer an address names', () => {
  it('shows the scenario named, pinned under the use case it plays', () => {
    const { state, misses } = explorerStateAt(withScenarioChosen(atStart(), 1), { explore: 'scenario', scenario: 'orders/place.feature:30' }, READING);

    expect([state.source, state.chosen, misses]).toEqual([{ kind: 'pinned', scenario: placeTwice, name: 'Place an order' }, 0, []]);
  });

  it('pins a scenario that plays no use case under its name, without the topic it is filed under', () => {
    const { state } = explorerStateAt(atStart(), { scenario: 'orders/paid.feature:5' }, READING);

    expect(state.source).toEqual({ kind: 'pinned', scenario: onPayment, name: 'Mark it paid' });
  });

  it('shows the scenario as the way or the stack named ran it, and as written for a way it lacks', () => {
    const viaWay = explorerStateAt(atStart(), { scenario: 'orders/place.feature:12', way: 'quick buy' }, READING).state.source;
    const onStack = explorerStateAt(atStart(), { scenario: 'orders/place.feature:12', stack: 'mysql' }, READING).state.source;
    const unknownWay = explorerStateAt(atStart(), { scenario: 'orders/place.feature:12', way: 'by phone' }, READING).state.source;

    expect([viaWay, onStack, unknownWay]).toEqual([
      { kind: 'pinned', scenario: scenarioAsWay(placeOrder, 'quick buy'), name: 'Place an order' },
      { kind: 'pinned', scenario: scenarioOnStack(placeOrder, 'mysql', ['postgres', 'mysql']), name: 'Place an order' },
      { kind: 'pinned', scenario: placeOrder, name: 'Place an order' },
    ]);
  });

  it('takes the view named', () => {
    expect(explorerStateAt(atStart(), { view: 'sequence' }, READING).state.viewMode).toBe('sequence');
  });

  it('shows the scenarios of the event named, on the scenario named among them', () => {
    const reading = { ...READING, scenariosOf: () => [placeOrder, onPayment] };

    const { state } = explorerStateAt(atStart(), { event: 'payment.done', scenario: 'orders/paid.feature:5' }, reading);

    expect([state.source, state.chosen]).toEqual([{ kind: 'event', id: 'payment.done' }, 1]);
  });

  it('says what it does not find, an unknown event leaving the source as it was', () => {
    const { state, misses } = explorerStateAt(atStart(), { event: 'order.lost', scenario: 'orders/ship.feature:3' }, READING);

    expect([state, misses]).toEqual([atStart(), ['order.lost', 'orders/ship.feature:3']]);
  });
});
