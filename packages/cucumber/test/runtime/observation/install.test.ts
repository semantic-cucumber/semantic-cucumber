import { currentStepPhase } from '../../../src/model/current-step-phase';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStubbedQueries, noteAwaitedWrite, noteOutageStub, noteStubbedQuery } from '@semantic-cucumber/system/internal';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { FrontActs } from '../../../src/runtime/front/front-acts';
import { currentScreenReads } from '../../../src/runtime/fact-checks/screen-reads';
import { KeptNow } from '@semantic-cucumber/system/internal';
import { installObservation, type ObservationDependencies, type ScenarioHookParameter, type StepHookParameter } from '../../../src/runtime/observation/install';
import { ScenarioObservation, type AnyObservable, type Movement } from '../../../src/runtime/observation/observation';
import type { UndeclaredTable, UndeclaredCall, StaticCall } from '../../../src/model/facts/run/observed-run';
import { BUILT, builtByLibrary } from '../../built-by-library';

const observableNamed = (name: string, form: 'journal' | 'state' = 'journal'): AnyObservable => builtByLibrary({
  name,
  form,
  mark: async () => 0,
  since: async () => [],
});

function harness() {
  let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
  let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
  let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
  let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
  const reported: { scenario: string; movements: readonly Movement[]; inherited: boolean }[] = [];
  const otherReactions: { scenario: string; movements: readonly Movement[] }[] = [];
  const screenReads: { scenario: string; reads: readonly Movement[] }[] = [];
  const notJudged: { scenario: string; reason: string | undefined }[] = [];

  return {
    reported,
    otherReactions,
    screenReads,
    notJudged,
    startScenario: async (p: ScenarioHookParameter) => await before?.(p),
    // AfterStep is the one that snapshots the open group, as Cucumber chains them around each step.
    step: async (type: string) => {
      await beforeStep?.({ pickleStep: { type } });
      await afterStep?.({ pickleStep: { type } });
    },
    endScenario: (p: ScenarioHookParameter) => after?.(p),
    install: (
      effects: EffectRegistry,
      observation: ScenarioObservation,
      nextReadTurn?: () => void,
      watchedStates?: () => readonly AnyObservable[],
      isSemanticStep?: (text: string) => boolean,
      declares?: (journal: AnyObservable) => boolean,
      frontActs?: ObservationDependencies['frontActs'],
    ) =>
      installObservation({ ...BUILT,
        ...(declares === undefined ? {} : { declares }),
        ...(frontActs === undefined ? {} : { frontActs }),
        nextReadTurn,
        watchedStates,
        isSemanticStep,
        effects,
        observation,
        before: (h) => (before = h),
        beforeStep: (h) => (beforeStep = h),
        afterStep: (h) => (afterStep = h),
        after: (h) => (after = h),
        matches: (text, pattern) => text === pattern,
        report: (movements, scenario, inherited) => reported.push({ scenario: scenario.scenario, movements, inherited }),
        reportOtherReactions: (movements, scenario) => otherReactions.push({ scenario: scenario.scenario, movements }),
        reportScreenReads: (reads, scenario) => screenReads.push({ scenario: scenario.scenario, reads }),
        reportEffectsNotJudged: (reason, scenario) => notJudged.push({ scenario: scenario.scenario, reason }),
      }),
  };
}

const pickle = (steps: { text: string; type: string }[]) => ({ pickle: { name: 'Un scénario', steps } });

/** A key of the browser as the library reads one: what it keeps now, and whether that changed since its mark. */
function keptByTheBrowser(name: string, kept: () => string | undefined): AnyObservable {
  const fingerprint = async () => kept() ?? 'absent';
  return { ...BUILT,
    name,
    form: 'state',
    keptByTheBrowser: true,
    read: async () => kept(),
    mark: fingerprint,
    since: async (mark: string) => ((await fingerprint()) === mark ? undefined : new KeptNow(kept())),
    fingerprint,
  } as AnyObservable;
}

describe('the phase of the step being played', () => {
  it('follows the steps as they begin, a setup until the first one does', async () => {
    const run = harness();
    run.install(new EffectRegistry(), new ScenarioObservation());
    await run.startScenario(pickle([{ text: 'the customer orders', type: 'Action' }]));
    const atTheStart = currentStepPhase();

    await run.step('Action');

    expect([atTheStart, currentStepPhase()]).toEqual(['given', 'when']);
  });
});

describe('installObservation', () => {
  afterEach(() => forgetStubbedQueries());

  // A partner stubbed outside any phrase — in a fact's `establish` — is still read by the act.
  it('mentions each query stubbed before the act, whatever step stubbed it, at the entry of the first When', async () => {
    const me = observableNamed('query:sessions.me');
    const effects = new EffectRegistry();
    const h = harness();
    h.install(effects, new ScenarioObservation());

    await h.startScenario(pickle([{ text: 'the customer has a default address', type: 'Context' }, { text: 'an act', type: 'Action' }]));
    await h.step('Context');
    noteStubbedQuery(me);
    expect(effects.measured()).not.toContain('query:sessions.me');

    await h.step('Action');
    expect(effects.measured()).toContain('query:sessions.me');
  });

  it('refuses the act when an answer awaits a write no stub of the scenario serves', async () => {
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation());
    await h.startScenario(pickle([{ text: 'the album holds two photos', type: 'Context' }, { text: 'the member takes a photo out', type: 'Action' }]));
    await h.step('Context');
    noteAwaitedWrite('albums:albumById', observableNamed('albums:removePhotos'));

    await expect(h.step('Action')).rejects.toThrow(/albums:albumById waits for albums:removePhotos/);
  });

  // A driver that never yields to the event loop (node:sqlite) answered the When's mark with a
  // read taken before the Given wrote: each step opens its read turn before marking.
  // A phrase on `created` hid a row moved to another account during the same act.
  it('reports a facet of a declared table that moved while a phrase read only another facet', async () => {
    let rows = [{ warehouseId: 'W1', accountId: 'other' }];
    const before = () => rows;
    const created: AnyObservable = { ...BUILT, name: 'db:orders.orderHistory.created', form: 'state', mark: async () => [], since: async () => [] };
    const updated: AnyObservable = { ...BUILT, name: 'db:orders.orderHistory.updated', form: 'state', mark: async () => [], since: async () => [] };
    const orderHistory = { ...BUILT,
      name: 'db:orders.orderHistory',
      form: 'state',
      leaves: [created, updated],
      mark: async () => before(),
      since: async (mark: typeof rows) => ({
        byLeaf: {
          'db:orders.orderHistory.created': [],
          'db:orders.orderHistory.updated': rows
            .filter((row) => mark.some((old) => old.warehouseId === row.warehouseId && old.accountId !== row.accountId))
            .map((after) => ({ before: mark.find((old) => old.warehouseId === after.warehouseId), after })),
        },
      }),
    } as AnyObservable;
    const effects = new EffectRegistry();
    effects.record({ pattern: 'the order history gains', system: created });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, () => [orderHistory]);

    const scenario = pickle([
      { text: 'the customer picks the warehouse', type: 'Action' },
      { text: 'the order history gains', type: 'Outcome' },
    ]);
    await h.startScenario(scenario);
    await h.step('Action');
    rows = [{ warehouseId: 'W1', accountId: 'mine' }];
    await observation.delta(created);
    await h.step('Outcome');
    await h.endScenario(scenario);

    expect(h.reported).toHaveLength(1);
    const [movement] = h.reported[0]!.movements;
    expect(Object.keys((movement!.delta as { byLeaf: object }).byLeaf)).toEqual(['db:orders.orderHistory.updated']);
  });

  it('reports a key of the browser storage the act wrote and no phrase read, with what it keeps now', async () => {
    let kept: string | undefined;
    const cart = keptByTheBrowser('storage:shop.cart', () => kept);
    const reported: Movement[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      watchedPresentStates: () => [cart],
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: (movements) => void reported.push(...movements),
      wait: async () => undefined,
    });
    const scenario = pickle([{ text: 'the customer adds a lamp', type: 'Action' }]);

    await before?.(scenario);
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    kept = 'lamp';
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(reported).toEqual([{ system: cart, delta: new KeptNow('lamp') }]);
  });

  it('reports as a hole what one play of a use case of several gestures left unchecked after its page opened', async () => {
    let kept: string | undefined;
    const cart = keptByTheBrowser('storage:shop.cart', () => kept);
    const acts = new FrontActs();
    const holes: Movement[] = [];
    const others: Movement[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      watchedPresentStates: () => [cart],
      frontActs: acts,
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: (movements) => void holes.push(...movements),
      reportOtherReactions: (movements) => void others.push(...movements),
      wait: async () => undefined,
    });
    const scenario = pickle([{ text: 'the customer adds a lamp from its menu', type: 'Action' }]);
    const addToCart = { description: 'Add to cart' };

    await before?.(scenario);
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    await acts.gesture(addToCart, true);
    await acts.arrived();
    await acts.gesture(addToCart, false);
    await acts.gesture(addToCart, false);
    kept = 'desk-lamp';
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(holes).toEqual([{ system: cart, delta: new KeptNow('desk-lamp') }]);
    expect(others).toEqual([]);
  });

  it('reports what gestures outside a use case left unchecked among the other effects, never as a hole', async () => {
    let kept: string | undefined;
    const viewed = keptByTheBrowser('storage:tab.recentlyViewed', () => kept);
    const acts = new FrontActs();
    const holes: Movement[] = [];
    const others: Movement[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      watchedPresentStates: () => [viewed],
      frontActs: acts,
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: (movements) => void holes.push(...movements),
      reportOtherReactions: (movements) => void others.push(...movements),
      wait: async () => undefined,
    });
    const scenario = pickle([{ text: 'the visitor browses to a product', type: 'Action' }]);

    await before?.(scenario);
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    await acts.gesture(undefined, true);
    await acts.gesture(undefined, false);
    kept = 'desk-lamp';
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(holes).toEqual([]);
    expect(others).toEqual([{ system: viewed, delta: new KeptNow('desk-lamp') }]);
  });

  it('reports at the end of the scenario the stubs its act never called', async () => {
    const customersQuery = observableNamed('query:customers.findCustomerByEmail');
    const reportedStubs: string[][] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      reportUncalled: (stubs) => reportedStubs.push([...stubs]),
      wait: async () => undefined,
    });
    const scenario = pickle([{ text: 'the customer lists the order history', type: 'Action' }]);

    await before?.(scenario);
    noteStubbedQuery(customersQuery);
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(reportedStubs).toEqual([['query:customers.findCustomerByEmail']]);
  });

  // d27: the run tells, for each system down, the operations of it the act met, the grace delay counted.
  it('reports at the end of the scenario the operations of a system down its act met', async () => {
    const calls: string[] = [];
    const reserveStock = { ...observableNamed('inventory:reservations:reserveStock'), mark: async () => calls.length, since: async (mark: number) => calls.slice(mark) };
    const releaseStock = observableNamed('inventory:reservations:releaseStock');
    const reported: unknown[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      reportOutages: (outages) => reported.push(outages),
      wait: async () => void calls.push('a late call from a consumer'),
    });
    const scenario = pickle([{ text: 'the customer places an order', type: 'Action' }]);

    await before?.(scenario);
    noteOutageStub({ operation: reserveStock as never, system: 'inventory:reservations', kind: 'command', whole: true });
    noteOutageStub({ operation: releaseStock, system: 'inventory:reservations', kind: 'command', whole: true });
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(reported).toEqual([[{ system: 'inventory:reservations', met: ['inventory:reservations:reserveStock'] }]]);
  });

  // A consumer calls its partner after the last step; the After gives it a grace delay.
  it('does not report a stub the service called during the grace delay after the last step', async () => {
    const calls: string[] = [];
    const customersQuery = { ...observableNamed('query:customers.findCustomerByEmail'), mark: async () => calls.length, since: async (mark: number) => calls.slice(mark) };
    const reportedStubs: string[][] = [];
    const waited: number[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      reportUncalled: (stubs) => reportedStubs.push([...stubs]),
      wait: async (ms) => {
        waited.push(ms);
        calls.push('a late call from a consumer');
      },
    });
    const scenario = pickle([{ text: 'the customer lists the order history', type: 'Action' }]);

    await before?.(scenario);
    noteStubbedQuery(customersQuery as never);
    await beforeStep?.({ pickleStep: { type: 'Action' } });
    await afterStep?.({ pickleStep: { type: 'Action' } });
    await after?.(scenario);

    expect(waited).toEqual([500]);
    expect(reportedStubs).toEqual([]);
  });

  it('opens a new read turn before the marks of each step', async () => {
    const order: string[] = [];
    const table: AnyObservable = { ...BUILT, name: 'db:t', form: 'journal', mark: async () => (order.push('mark'), 0), since: async () => [] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a row is written', system: table });
    const h = harness();
    h.install(effects, new ScenarioObservation(), () => order.push('read turn'));

    await h.startScenario(pickle([{ text: 'an act', type: 'Action' }, { text: 'a row is written', type: 'Outcome' }]));
    await h.step('Action');
    await h.step('Outcome');

    expect(order.slice(0, 2)).toEqual(['read turn', 'mark']);
    expect(order.filter((entry) => entry === 'read turn')).toHaveLength(2);
  });

  it('infers from the pickle the systems the scenario will observe', async () => {
    const mailbox = observableNamed('boîte');
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent to Marie', system: mailbox });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(
      pickle([
        { text: 'a customer opens a session', type: 'Action' },
        { text: 'a mail is sent to Marie', type: 'Outcome' },
      ]),
    );

    expect(observation.idle).toBe(false);
  });

  it('stays inert when the corpus observes no system', async () => {
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(new EffectRegistry(), observation);

    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));

    expect(observation.idle).toBe(true);
  });

  // The blind spot is a scenario producing an effect without observing it: marking only what it names would blind
  // the notice exactly where it matters.
  it('watches the corpus journals even when the scenario does not name them', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: observableNamed('boîte') });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));

    expect(observation.idle).toBe(false);
  });

  // A system left out of `systems` asks for its driver only in the scenarios that name it.
  it('leaves out of a scenario the journal of a system the project did not declare, unless the scenario names it', async () => {
    const effects = new EffectRegistry();
    const live = observableNamed('push:live');
    effects.record({ pattern: 'Grace hears live', system: live });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, undefined, () => false);

    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));
    expect(observation.idle).toBe(true);

    await h.startScenario(pickle([{ text: 'Grace hears live', type: 'Outcome' }]));
    expect(observation.idle).toBe(false);
  });

  // A state costs a query, a journal only a counter.
  it('watches a state system only when a phrase names it', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a shipment was created', system: observableNamed('base', 'state') });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));

    expect(observation.idle).toBe(true);
  });

  // Matching Given or When phrases would snapshot systems nothing reads.
  it('looks only at observation phrases', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a shipment was created', system: observableNamed('base', 'state') });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'a shipment was created', type: 'Context' }]));

    expect(observation.idle).toBe(true);
  });

  it('starts from scratch on each scenario', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a shipment was created', system: observableNamed('base', 'state') });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'a shipment was created', type: 'Outcome' }]));
    await h.endScenario(pickle([]));
    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));

    expect(observation.idle).toBe(true);
  });

  // The mark is taken on entering the group: two consecutive Whens are one arc.
  it('takes a single mark for a run of Whens', async () => {
    const movingMailbox = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: movingMailbox });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'a mail is sent', type: 'Outcome' }]));
    await h.step('Context');
    await h.step('Action');
    await h.step('Action');
    await h.step('Result');

    expect(await observation.delta(movingMailbox)).toEqual(['un courriel']);
  });

  it('reports at the end of the scenario what nothing observed', async () => {
    const movingMailbox = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: movingMailbox });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'a mail is sent', type: 'Outcome' }]));
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported).toHaveLength(1);
    expect(h.reported[0]!.scenario).toBe('Un scénario');
  });

  // A project After that resets a system (Wiremock clears its journal) runs before ours. The reading taken at
  // AfterStep precedes that cleanup, so the effect is kept rather than erased.
  it('records the effect step by step, even if a project After then empties the system', async () => {
    let emptied = false;
    const journal = { ...observableNamed('boîte'), since: async () => (emptied ? [] : ['un courriel']) };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: journal });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation);

    await h.startScenario(pickle([{ text: 'a mail is sent', type: 'Outcome' }]));
    await h.step('Action');
    emptied = true;
    await h.endScenario(pickle([]));

    expect(h.reported).toHaveLength(1);
    expect(h.reported[0]!.movements[0]!.system.name).toBe('boîte');
  });

  it('stays silent when nothing moved', async () => {
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(new EffectRegistry(), observation);

    await h.startScenario(pickle([]));
    await h.endScenario(pickle([]));

    expect(h.reported).toEqual([]);
  });

  it('takes no mark, and never calls the system, when the corpus observes nothing', async () => {
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(new EffectRegistry(), observation);

    await h.startScenario(pickle([{ text: 'la réponse contient 200', type: 'Outcome' }]));

    await expect(h.step('Action')).resolves.toBeUndefined();
    expect(observation.idle).toBe(true);
  });

  it('does not break on a pickle without steps', async () => {
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(new EffectRegistry(), observation);

    await expect(h.startScenario({})).resolves.toBeUndefined();
    expect(observation.idle).toBe(true);
  });
});

// A scenario that keeps a non-semantic step plays former bodies the observation cannot read.
describe('installObservation, buses settled before the last reading', () => {
  /** A message the service published before answering, which reaches the suite only once the bus is waited for. */
  function lateMessage() {
    let arrived = false;
    const journal = { ...observableNamed('bus:customers'), since: async () => (arrived ? ['CustomerDeleted'] : []) };
    return { journal, arrive: () => void (arrived = true) };
  }

  async function play(settleBuses?: (scenario: { scenario: string }) => Promise<void>) {
    const { journal, arrive } = lateMessage();
    const effects = new EffectRegistry();
    const reported: string[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    const settled: string[] = [];
    installObservation({
      effects,
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      declaredJournals: () => [journal],
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: (movements) => reported.push(...movements.map((movement) => movement.system.name)),
      settleBuses:
        settleBuses === undefined
          ? undefined
          : async (scenario) => {
              settled.push(scenario.scenario);
              arrive();
              await settleBuses(scenario);
            },
    });
    const steps = pickle([
      { text: 'the customer has an account', type: 'Context' },
      { text: 'the customer deletes the account', type: 'Action' },
      { text: 'the response status is 204', type: 'Outcome' },
    ]);
    await before?.(steps);
    for (const step of steps.pickle.steps) {
      await beforeStep?.({ pickleStep: { type: step.type } });
      await afterStep?.({ pickleStep: { type: step.type } });
    }
    await after?.(steps);
    return { reported, settled };
  }

  it('shows a message still on its way when the act answered, once the bus delivered it', async () => {
    const { reported, settled } = await play(async () => undefined);

    expect(reported).toEqual(['bus:customers']);
    expect(settled).toEqual(['Un scénario']);
  });

  it('misses it without the wait, which is the defect the wait closes', async () => {
    expect((await play()).reported).toEqual([]);
  });

  // A page goes on after the Then it satisfied: a second order, a toast, an emptied cart. What it still sends may publish.
  // A page a Given opened may still be loading when the act begins: what it loads then is not the act's.
  it('waits for the page at rest before the mark of the act, and before the last reading the page first, then the buses', async () => {
    const { journal, arrive } = lateMessage();
    const waited: string[] = [];
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    const reported: string[] = [];
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      declaredJournals: () => [journal],
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: (movements) => reported.push(...movements.map((movement) => movement.system.name)),
      settlePage: async () => {
        waited.push(waited.length === 0 ? 'page before the act' : 'page');
        if (waited.length > 1) arrive();
      },
      settleBuses: async () => void waited.push('buses'),
    });
    const steps = pickle([
      { text: 'the customer places the order', type: 'Action' },
      { text: 'orders received the order', type: 'Outcome' },
    ]);
    await before?.(steps);
    for (const step of steps.pickle.steps) {
      await beforeStep?.({ pickleStep: { type: step.type } });
      await afterStep?.({ pickleStep: { type: step.type } });
    }
    await after?.(steps);

    expect([waited, reported]).toEqual([['page before the act', 'page', 'buses'], ['bus:customers']]);
  });
});

describe('installObservation, the page an act left loading', () => {
  async function waitsOf(leavesAPageLoading: boolean): Promise<string[]> {
    let moment = 'none';
    const waited: string[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      frontActs: {
        watch: () => undefined,
        enterStep: () => undefined,
        sort: async () => ({ holes: [], others: [] }),
        playedInBrowser: () => true,
        attributesEffects: () => true,
        leavesAnOpenedPageLoading: () => leavesAPageLoading,
      },
      settlePage: async () => void waited.push(`page at ${moment}`),
      settleBuses: async () => void waited.push('buses'),
    });
    const steps = pickle([
      { text: 'the visitor opens the product', type: 'Action' },
      { text: 'the gallery has no thumbnail', type: 'Outcome' },
      { text: 'the price is shown', type: 'Outcome' },
      { text: 'the cart is empty', type: 'Outcome' },
    ]);
    await before?.(steps);
    for (const [rank, played] of steps.pickle.steps.entries()) {
      moment = `start of ${played.type} ${rank}`;
      await beforeStep?.({ pickleStep: { type: played.type } });
      moment = `end of ${played.type} ${rank}`;
      await afterStep?.({ pickleStep: { type: played.type }, result: { status: 'PASSED' } });
    }
    await after?.(steps);
    return waited;
  }

  it('is waited at rest at the start of the first step after the act, and of none of the next', async () => {
    expect(await waitsOf(true)).toEqual(['page at start of Action 0', 'page at start of Outcome 1', 'page at end of Outcome 3', 'buses']);
  });

  it('is not waited after an act that left no page loading', async () => {
    expect(await waitsOf(false)).toEqual(['page at start of Action 0', 'page at end of Outcome 3', 'buses']);
  });
});

describe('installObservation, one notice per scenario', () => {
  it('reports in one go the message nobody asserted and the state written without a phrase', async () => {
    const message: Movement = { system: observableNamed('bus:orders'), delta: ['OrderCancelled'] };
    const audit: Movement = { system: observableNamed('db:audit.events', 'state'), delta: { countChange: 1 } };
    const observation = Object.assign(new ScenarioObservation(), {
      unconsulted: () => [message],
      holes: async () => [audit],
    });
    const h = harness();
    h.install(new EffectRegistry(), observation);

    const scenario = pickle([{ text: 'Alice cancels the order', type: 'Action' }]);
    await h.startScenario(scenario);
    await h.step('Action');
    await h.endScenario(scenario);

    expect(h.reported.map((report) => report.movements.map((movement) => movement.system.name))).toEqual([['bus:orders', 'db:audit.events']]);
  });
});

describe('installObservation in a scenario an event triggers', () => {
  const unasserted = (received: { id: string; message: unknown }[]) => {
    const message: Movement = { system: observableNamed('mail:outbox'), delta: ['welcome'] };
    const audit: Movement = { system: observableNamed('db:audit.events', 'state'), delta: { countChange: 1 } };
    return Object.assign(new ScenarioObservation(), {
      unconsulted: () => [message],
      holes: async () => [audit],
      receivedEvents: () => received,
    });
  };

  it('blames no effect on it: what no phrase checked is another reaction of the event, never unasserted', async () => {
    const h = harness();
    h.install(new EffectRegistry(), unasserted([{ id: 'CustomerRegistered', message: {} }]));

    const scenario = pickle([{ text: 'customers announces a registration', type: 'Action' }]);
    await h.startScenario(scenario);
    await h.step('Action');
    await h.endScenario(scenario);

    expect(h.reported).toEqual([]);
    expect(h.otherReactions.map((report) => report.movements.map((movement) => movement.system.name))).toEqual([['mail:outbox', 'db:audit.events']]);
  });

  it('still blames on a scenario no event triggered what no phrase checked', async () => {
    const h = harness();
    h.install(new EffectRegistry(), unasserted([]));

    const scenario = pickle([{ text: 'Alice registers', type: 'Action' }]);
    await h.startScenario(scenario);
    await h.step('Action');
    await h.endScenario(scenario);

    expect(h.reported).toHaveLength(1);
    expect(h.otherReactions).toEqual([]);
  });
});

describe('installObservation, on why the effects of a scenario are not judged its own', () => {
  const played = async (h: ReturnType<typeof harness>, steps: { text: string; type: string }[]) => {
    const scenario = pickle(steps);
    await h.startScenario(scenario);
    for (const step of steps) await h.step(step.type);
    await h.endScenario(scenario);
  };

  // Said with no rule rather than not said: under --retry it is what forgets the rule of an attempt that failed earlier.
  it('says of a scenario whose When played and whose every step is semantic that no rule sets it apart', async () => {
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation());

    await played(h, [{ text: 'Alice registers', type: 'Action' }]);

    expect(h.notJudged).toEqual([{ scenario: 'Un scénario', reason: undefined }]);
  });

  it('says that the Whens of a front did not play one use case alone', async () => {
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation(), undefined, undefined, undefined, undefined, {
      watch: () => undefined,
      enterStep: () => undefined,
      sort: async (silent) => ({ holes: [], others: silent }),
      playedInBrowser: () => true,
      attributesEffects: () => false,
      leavesAnOpenedPageLoading: () => false,
    });

    await played(h, [{ text: 'Alice opens the cart', type: 'Action' }]);

    expect(h.notJudged).toEqual([{ scenario: 'Un scénario', reason: 'notOneUseCase' }]);
  });

  it('says the event a When received, whether the scenario moved anything or not', async () => {
    const h = harness();
    h.install(new EffectRegistry(), Object.assign(new ScenarioObservation(), { receivedEvents: () => [{ id: 'CustomerRegistered', message: {} }] }));

    await played(h, [{ text: 'customers announces a registration', type: 'Action' }]);

    expect(h.notJudged).toEqual([{ scenario: 'Un scénario', reason: 'eventReceived' }]);
  });

  it('says the step that is not semantic from the When on', async () => {
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation(), undefined, undefined, (text) => text !== 'an old step checks');

    await played(h, [{ text: 'Alice registers', type: 'Action' }, { text: 'an old step checks', type: 'Outcome' }]);

    expect(h.notJudged).toEqual([{ scenario: 'Un scénario', reason: 'formerStep' }]);
  });

  it('says that no When played', async () => {
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation());

    await played(h, [{ text: 'Alice is a customer', type: 'Context' }]);

    expect(h.notJudged).toEqual([{ scenario: 'Un scénario', reason: 'noAct' }]);
  });
});

describe('installObservation in an inherited scenario', () => {
  const PHRASE = 'the order is recorded';

  it('reports what moved as inherited', async () => {
    const moved = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: moved });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, (text) => text === 'a mail is sent');

    await h.startScenario(pickle([{ text: 'an old step acts', type: 'Action' }, { text: 'a mail is sent', type: 'Outcome' }]));
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported.map((entry) => entry.inherited)).toEqual([true]);
  });

  it('reports what moved in an entirely semantic scenario as not inherited', async () => {
    const moved = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: moved });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, () => true);

    await h.startScenario(pickle([{ text: 'a mail is sent', type: 'Outcome' }]));
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported.map((entry) => entry.inherited)).toEqual([false]);
  });

  // A former step before the When cannot check what moved after it: the run judges those writes as in any scenario.
  it('reports what moved as judged when the only steps not semantic come before the When', async () => {
    const moved = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: moved });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, (text) => text !== 'an old step seeds');

    await h.startScenario(pickle([{ text: 'an old step seeds', type: 'Context' }, { text: 'the customer orders', type: 'Action' }, { text: 'nothing else', type: 'Outcome' }]));
    await h.step('Context');
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported.map((entry) => entry.inherited)).toEqual([false]);
  });

  it('reports what moved as inherited when a step from the When on plays its former body', async () => {
    const moved = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: moved });
    effects.record({ pattern: PHRASE, system: observableNamed('base', 'state') });
    effects.declareFormerBody(PHRASE);
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, (text) => text !== 'an old step seeds');

    await h.startScenario(pickle([{ text: 'an old step seeds', type: 'Context' }, { text: 'the customer orders', type: 'Action' }, { text: PHRASE, type: 'Outcome' }]));
    await h.step('Context');
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported.map((entry) => entry.inherited)).toEqual([true]);
  });

  it('reports what moved as inherited when a step after the When is not semantic', async () => {
    const moved = { ...observableNamed('boîte'), since: async () => ['un courriel'] };
    const effects = new EffectRegistry();
    effects.record({ pattern: 'a mail is sent', system: moved });
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, (text) => text !== 'an old step checks');

    await h.startScenario(pickle([{ text: 'the customer orders', type: 'Action' }, { text: 'an old step checks', type: 'Outcome' }]));
    await h.step('Action');
    await h.endScenario(pickle([]));

    expect(h.reported.map((entry) => entry.inherited)).toEqual([true]);
  });

  it('does not watch the system of a phrase whose former body plays', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: PHRASE, system: observableNamed('base', 'state') });
    effects.declareFormerBody(PHRASE);
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, (text) => text === PHRASE);

    await h.startScenario(pickle([{ text: 'an old step acts', type: 'Action' }, { text: PHRASE, type: 'Outcome' }]));

    expect(observation.idle).toBe(true);
  });

  it('still watches that system when the scenario is entirely semantic, the semantic body playing', async () => {
    const effects = new EffectRegistry();
    effects.record({ pattern: PHRASE, system: observableNamed('base', 'state') });
    effects.declareFormerBody(PHRASE);
    const observation = new ScenarioObservation();
    const h = harness();
    h.install(effects, observation, undefined, undefined, () => true);

    await h.startScenario(pickle([{ text: PHRASE, type: 'Outcome' }]));

    expect(observation.idle).toBe(false);
  });
});

describe('installObservation, one reading per scenario', () => {
  /** A scenario played step by step, each step ending with the status Cucumber gives its AfterStep. */
  async function play(statuses: readonly string[], types: readonly string[] = statuses.map(() => 'Action')) {
    const observation = new ScenarioObservation();
    const readings = { openGroup: 0, sentinels: 0, consumed: 0 };
    vi.spyOn(observation, 'snapshotOpenGroup').mockImplementation(async () => void readings.openGroup++);
    vi.spyOn(observation, 'snapshotSentinels').mockImplementation(async () => void readings.sentinels++);
    vi.spyOn(observation, 'snapshotConsumed').mockImplementation(async () => void readings.consumed++);
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation,
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: () => undefined,
      declaredJournals: () => [observableNamed('bus:orders')],
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
    });
    const scenario = pickle(types.map((type, index) => ({ text: `step ${index}`, type })));
    await before?.(scenario);
    for (const [index, status] of statuses.entries()) {
      await beforeStep?.({ pickleStep: { type: types[index] } });
      await afterStep?.({ pickleStep: { type: types[index] }, result: { status } });
      // Cucumber runs no hook for the steps after one that did not pass.
      if (status !== 'PASSED') break;
    }
    return readings;
  }

  it('reads the open group, the sentinels and the stubs once, after the last step', async () => {
    expect(await play(['PASSED', 'PASSED', 'PASSED', 'PASSED'], ['Context', 'Action', 'Outcome', 'Outcome'])).toEqual({
      openGroup: 1,
      sentinels: 1,
      consumed: 1,
    });
  });

  it('reads them at the step that fails, since the steps after it never run', async () => {
    expect(await play(['PASSED', 'FAILED', 'SKIPPED'], ['Action', 'Outcome', 'Outcome'])).toEqual({
      openGroup: 1,
      sentinels: 1,
      consumed: 1,
    });
  });

  it('reads them at a pending step too, which stops the scenario the same way', async () => {
    expect(await play(['PASSED', 'PENDING', 'SKIPPED'], ['Action', 'Outcome', 'Outcome'])).toEqual({
      openGroup: 1,
      sentinels: 1,
      consumed: 1,
    });
  });
});

describe('installObservation, the tables no view declares', () => {
  const orderHistory: UndeclaredTable = { database: 'default', table: 'order_history', countChange: 1 };
  const setup: UndeclaredCall = { method: 'GET', path: '/setups/s1', count: 1 };

  async function play(types: readonly string[], moved: readonly UndeclaredTable[] = [orderHistory], inBrowser = false) {
    const calls: string[] = [];
    const reported: { scenario: string; tables: readonly UndeclaredTable[] }[] = [];
    const reportedCalls: { scenario: string; calls: readonly UndeclaredCall[]; unverified?: unknown }[] = [];
    const reportedOutbound: { scenario: string; calls: readonly { operation: string; count: number }[] }[] = [];
    const reportedStatic: { scenario: string; calls: readonly StaticCall[] }[] = [];
    const reportedUnmocked: { scenario: string; calls: readonly StaticCall[] }[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      undeclaredTables: {
        baseline: async () => void calls.push('baseline'),
        snapshot: async () => void calls.push('snapshot'),
        moved: () => (calls.includes('baseline') ? moved : []),
      },
      reportUndeclaredTables: (tables, scenario) => reported.push({ scenario: scenario.scenario, tables }),
      frontActs: { watch: () => undefined, enterStep: () => undefined, sort: async (silent) => ({ holes: silent, others: [] }), playedInBrowser: () => inBrowser, attributesEffects: () => true, leavesAnOpenedPageLoading: () => false },
      undeclaredCalls: {
        baseline: async () => void calls.push('baseline calls'),
        snapshot: async () => void calls.push('snapshot calls'),
        moved: () => (calls.includes('baseline calls') ? [setup] : []),
        declaredCalls: () => (calls.includes('snapshot calls') ? [{ operation: 'inventory:readStock', count: 2 }] : undefined),
        actCalls: () => (calls.includes('snapshot calls') ? [] : undefined),
        unmockedQueries: () => unmockedByTheAct,
        unverified: () => ({ authentication: [], duringLoading: [flags], afterOpening: [] }),
      },
      reportUndeclaredCalls: (undeclared, scenario, unverified) => reportedCalls.push({ scenario: scenario.scenario, calls: undeclared, ...(unverified ? { unverified } : {}) }),
      reportOutboundCalls: (outbound, scenario) => reportedOutbound.push({ scenario: scenario.scenario, calls: outbound }),
      staticMappings: {
        mark: async () => void calls.push('mark mappings'),
        served: () => (calls.includes('mark mappings') ? [reserved] : undefined),
      },
      reportUnmockedQueries: (unmocked, scenario) => reportedUnmocked.push({ scenario: scenario.scenario, calls: unmocked }),
      reportStaticCalls: (served, scenario) => reportedStatic.push({ scenario: scenario.scenario, calls: served }),
    });
    const scenario = pickle(types.map((type, index) => ({ text: `step ${index}`, type })));
    await before?.(scenario);
    for (const type of types) {
      calls.push(type);
      await beforeStep?.({ pickleStep: { type } });
      await afterStep?.({ pickleStep: { type }, result: { status: 'PASSED' } });
    }
    await after?.(scenario);
    return { calls, reported, reportedCalls, reportedOutbound, reportedStatic, reportedUnmocked };
  }

  const flags: UndeclaredCall = { method: 'GET', path: '/flags', count: 2 };
  let unmockedByTheAct: (StaticCall & { operation: string })[] = [];
  beforeEach(() => (unmockedByTheAct = []));
  const reserved: StaticCall = { operation: 'inventory:reserve', method: 'POST', path: '/reservations', count: 1, samples: [] };

  it('fingerprints them after the Given, at the first When, and again after the last step', async () => {
    const { calls } = await play(['Context', 'Action', 'Action', 'Outcome']);

    expect(calls).toEqual(['Context', 'mark mappings', 'Action', 'baseline', 'baseline calls', 'Action', 'Outcome', 'snapshot', 'snapshot calls']);
  });

  it('notes the mappings there at the first step, after the project hooks, and reports the act calls static ones served', async () => {
    const { reportedStatic } = await play(['Context', 'Action', 'Outcome']);

    expect(reportedStatic).toEqual([{ scenario: 'Un scénario', calls: [reserved] }]);
  });

  it('reports the queries of the act no mock answered', async () => {
    unmockedByTheAct = [{ operation: 'catalog:readProduct', method: 'GET', path: '/products/mug-old', count: 1, samples: [] }];

    expect((await play(['Context', 'Action', 'Outcome'])).reportedUnmocked).toEqual([{ scenario: 'Un scénario', calls: unmockedByTheAct }]);
  });

  // Under --retry a scenario that fails in a Given closes with no act: saying none is what forgets its earlier attempt.
  it('reports none for a scenario that reached no act, whatever its journal held', async () => {
    unmockedByTheAct = [{ operation: 'catalog:readProduct', method: 'GET', path: '/products/mug-old', count: 1, samples: [] }];

    expect((await play(['Context', 'Outcome'])).reportedUnmocked).toEqual([{ scenario: 'Un scénario', calls: [] }]);
  });

  it('reports at the end of the scenario the calls each declared operation received during the act (d20)', async () => {
    const { reportedOutbound } = await play(['Context', 'Action', 'Outcome']);

    expect(reportedOutbound).toEqual([{ scenario: 'Un scénario', calls: [{ operation: 'inventory:readStock', count: 2 }] }]);
  });

  it('reports at the end of the scenario the calls its act made on no declared route', async () => {
    const { reportedCalls } = await play(['Context', 'Action', 'Outcome']);

    expect(reportedCalls).toEqual([{ scenario: 'Un scénario', calls: [setup] }]);
  });

  it('reports the undeclared calls of a When played in the browser as observed, sorted, never as undeclared', async () => {
    const { reportedCalls } = await play(['Context', 'Action', 'Outcome'], [orderHistory], true);

    expect(reportedCalls).toEqual([{ scenario: 'Un scénario', calls: [], unverified: { authentication: [], duringLoading: [flags], afterOpening: [] } }]);
  });

  it('reports at the end of the scenario those its act wrote', async () => {
    const { reported } = await play(['Context', 'Action', 'Outcome']);

    expect(reported).toEqual([{ scenario: 'Un scénario', tables: [orderHistory] }]);
  });

  it('reports nothing when the act wrote none of them', async () => {
    expect((await play(['Action', 'Outcome'], [])).reported).toEqual([]);
  });

  it('never fingerprints them in a scenario without a When, whose Given writes are its setting', async () => {
    const { calls, reported } = await play(['Context', 'Outcome']);

    expect(calls).not.toContain('baseline');
    expect(calls).not.toContain('baseline calls');
    expect(reported).toEqual([]);
  });
});

describe('installObservation, each step observed with run --observe', () => {
  const document = {
    feature: {
      children: [
        { background: { steps: [{ id: 'b1', location: { line: 4 } }] } },
        { scenario: { steps: [{ id: 's1', location: { line: 7 } }, { id: 's2', location: { line: 8 } }, { id: 's3', location: { line: 9 } }, { id: 's4', location: { line: 10 } }] } },
      ],
    },
  };

  async function play(steps: readonly { id: string; text: string; type: string }[]) {
    const calls: string[] = [];
    const reported: unknown[] = [];
    let before: ((p: ScenarioHookParameter) => void | Promise<void>) | undefined;
    let beforeStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let afterStep: ((p: StepHookParameter) => Promise<void>) | undefined;
    let after: ((p: ScenarioHookParameter) => Promise<void>) | undefined;
    installObservation({
      effects: new EffectRegistry(),
      observation: new ScenarioObservation(),
      before: (h) => (before = h),
      beforeStep: (h) => (beforeStep = h),
      afterStep: (h) => (afterStep = h),
      after: (h) => (after = h),
      matches: (text, pattern) => text === pattern,
      report: () => undefined,
      prepare: async () => void calls.push('prepare'),
      observeSteps: {
        beginScenario: async () => void calls.push('begin'),
        endStep: async (step) => void calls.push(JSON.stringify(step)),
        finish: () => ({ steps: [] }),
      },
      reportStepObservation: (observed, scenario) => reported.push({ scenario: scenario.scenario, observed }),
    });
    const scenario = pickle(steps.map(({ text, type }) => ({ text, type })));
    await before?.(scenario);
    // A Before of the project, declared after the library's: a legacy suite empties its tables there.
    calls.push('project before');
    for (const { id, text, type } of steps) {
      const pickleStep = { type, text, astNodeIds: [id] };
      await beforeStep?.({ gherkinDocument: document, pickleStep });
      await afterStep?.({ gherkinDocument: document, pickleStep, result: { status: 'PASSED' } });
    }
    await after?.(scenario);
    return { calls, reported };
  }

  it('begins at the first step, after the Before of the project, then closes a window at the end of each step, Background included, with its line and phase', async () => {
    const { calls } = await play([
      { id: 'b1', text: 'the customer email is unconfirmed', type: 'Context' },
      { id: 's1', text: 'the order "o1" has no owner', type: 'Context' },
      { id: 's2', text: 'a customer calls POST /v1/checkout', type: 'Action' },
      { id: 's3', text: 'the response status is 200', type: 'Outcome' },
    ]);

    expect(calls).toEqual([
      'prepare',
      'project before',
      'begin',
      JSON.stringify({ line: 4, text: 'the customer email is unconfirmed', phase: 'given', fromBackground: true }),
      JSON.stringify({ line: 7, text: 'the order "o1" has no owner', phase: 'given', fromBackground: false }),
      JSON.stringify({ line: 8, text: 'a customer calls POST /v1/checkout', phase: 'when', fromBackground: false }),
      JSON.stringify({ line: 9, text: 'the response status is 200', phase: 'then', fromBackground: false }),
    ]);
  });

  it('gives a step written with * the phase of the step before it', async () => {
    const { calls } = await play([
      { id: 's1', text: 'an act', type: 'Action' },
      { id: 's2', text: 'another act', type: 'Unknown' },
    ]);

    expect(calls.at(-1)).toBe(JSON.stringify({ line: 8, text: 'another act', phase: 'when', fromBackground: false }));
  });

  it('reports what it observed at the end of the scenario', async () => {
    const { reported } = await play([{ id: 's1', text: 'an act', type: 'Action' }]);

    expect(reported).toEqual([{ scenario: 'Un scénario', observed: { steps: [] } }]);
  });
});

describe('what the state checks of a scenario read, for the report', () => {
  it('reports at the end of the scenario what its checks read on screen, then forgets it', async () => {
    const panel = builtByLibrary({ name: 'dom:account::addresses', form: 'state' as const, mark: async () => null, since: async () => [] });
    const h = harness();
    h.install(new EffectRegistry(), new ScenarioObservation());
    const scenario = pickle([{ text: 'the addresses panel is shown', type: 'Outcome' }]);
    await h.startScenario(scenario);
    currentScreenReads.note(panel, [{ text: 'Delivery addresses' }]);
    await h.step('Outcome');
    await h.endScenario(scenario);

    expect(h.screenReads.map(({ reads }) => reads.map((read) => [read.system.name, read.delta]))).toEqual([[['dom:account::addresses', [{ text: 'Delivery addresses' }]]]]);
    expect(currentScreenReads.take()).toEqual([]);
  });
});
