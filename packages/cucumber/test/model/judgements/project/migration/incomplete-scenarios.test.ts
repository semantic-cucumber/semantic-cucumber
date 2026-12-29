import { describe, expect, it } from 'vitest';
import { INCOMPLETENESS_FAMILIES, INCOMPLETENESS_KINDS, judgeScenarios, type JudgedScenario } from '../../../../../src/model/judgements/project/migration/incomplete-scenarios';

const feature = 'features/order/read.feature';

function judged(over: Partial<JudgedScenario> = {}): JudgedScenario {
  return {
    key: `${feature}:3`,
    feature,
    line: 3,
    gherkin: [
      { text: 'a customer', role: 'context', semantic: true, line: 4 },
      { text: 'the customer reads the order', role: 'action', semantic: true, line: 5 },
      { text: 'the response status is 200', role: 'outcome', semantic: true, line: 6 },
    ],
    ...over,
  };
}

describe('the incomplete scenarios', () => {
  it('counts a scenario whose steps are all semantic as complete', () => {
    const result = judgeScenarios([judged()], [], []);

    expect(result).toMatchObject({ total: 1, complete: 1, scenarios: [], measuredWithRun: false });
  });

  it('points each classic step at its line: a When without use case, a Given, a Then', () => {
    const scenario = judged({
      gherkin: [
        { text: 'the order "o1" exists', role: 'context', semantic: false, line: 4 },
        { text: 'a client calls GET /v1/order/o1', role: 'action', semantic: false, line: 5 },
        { text: 'the order response is:', role: 'outcome', semantic: false, line: 6 },
      ],
    });

    expect(judgeScenarios([scenario], [], []).scenarios).toEqual([
      {
        key: `${feature}:3`,
        problems: [
          { kind: 'classicGiven', line: 4, text: 'the order "o1" exists' },
          { kind: 'noUseCase', line: 5, text: 'a client calls GET /v1/order/o1' },
          { kind: 'classicThen', line: 6, text: 'the order response is:' },
        ],
      },
    ]);
  });

  it('names a scenario that plays several acts at its second one, whatever it writes', () => {
    const twoActs = judged({
      actions: ['Close a session', 'Reopen a session'],
      gherkin: [
        { text: 'the customer closes the session', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the customer reopens the session', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
        { text: 'the customer is told the status', role: 'outcome', semantic: true, line: 6 },
      ],
    });

    expect(judgeScenarios([twoActs], [], ['Close a session', 'Reopen a session']).scenarios).toEqual([
      { key: `${feature}:3`, problems: [{ kind: 'severalActs', line: 5, text: 'the customer reopens the session' }] },
    ]);
  });

  it('counts the same use case played twice as several acts, and an event received as an act', () => {
    const twice = judged({
      key: 'twice',
      actions: ['Send the reminders'],
      gherkin: [
        { text: 'the agent sends the reminders', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the agent sends the reminders', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
      ],
    });
    const eventThenAct = judged({
      key: 'event',
      actions: ['Record a payment', 'List my orders'],
      gherkin: [
        { text: 'a payment is received:', role: 'action', semantic: true, line: 4, operation: 'MessageReceived' },
        { text: 'the customer lists their orders', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
      ],
    });

    const kinds = judgeScenarios([twice, eventThenAct], [], ['Send the reminders', 'Record a payment', 'List my orders']).scenarios.map(({ key, problems }) => [key, problems.map(({ kind }) => kind)]);

    expect(kinds).toEqual([
      ['twice', ['severalActs']],
      ['event', ['severalActs']],
    ]);
  });

  // Gestures stay allowed on a front: a step made of them names no intention, and is no problem for it.
  it('asks no use case of a front act made of gestures', () => {
    const gestures = judged({
      actions: [],
      gherkin: [
        { text: 'the customer opens their cart', role: 'action', semantic: true, line: 4, operation: 'ActorInteractsWithUI' },
        { text: 'the customer checks out', role: 'action', semantic: true, line: 5, operation: 'ActorInteractsWithUI' },
      ],
    });

    expect(judgeScenarios([gestures], [], [], undefined, { front: true }).scenarios).toEqual([]);
  });

  it('asks a use case of a front When that performs, as on a back', () => {
    const empty = judged({ actions: [], gherkin: [{ text: 'the customer checks out', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' }] });

    expect(judgeScenarios([empty], [], [], undefined, { front: true }).scenarios[0]?.problems).toEqual([{ kind: 'noUseCase', line: 5, text: 'the customer checks out' }]);
  });

  it('counts as several Whens two use cases of the screen, or gestures beside a use case, placed at the gestures', () => {
    const twoUseCases = judged({
      key: 'two',
      actions: ['Place an order', 'Cancel an order'],
      gherkin: [
        { text: 'the customer opens the catalog', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the customer places the order', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms', performs: 'placeOrder' },
        { text: 'the customer cancels the order', role: 'action', semantic: true, line: 6, operation: 'ActorPerforms', performs: 'cancelOrder' },
      ],
    });
    const oneUseCase = judged({
      key: 'one',
      actions: ['Place an order'],
      gherkin: [
        { text: 'the customer opens the catalog', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the customer places the order', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms', performs: 'placeOrder' },
      ],
    });

    const judgedOnAFront = judgeScenarios([twoUseCases, oneUseCase], [], ['Place an order', 'Cancel an order'], undefined, { front: true });

    expect(judgedOnAFront.scenarios).toEqual([
      { key: 'two', problems: [{ kind: 'severalActs', line: 4, text: 'the customer opens the catalog' }] },
      { key: 'one', problems: [{ kind: 'severalActs', line: 4, text: 'the customer opens the catalog' }] },
    ]);
  });

  it('leaves alone the gestures of a front, which the use cases of a front will judge', () => {
    const gestures = judged({
      actions: [],
      gherkin: [
        { text: 'the customer opens their cart', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the customer checks out', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
      ],
    });

    expect(judgeScenarios([gestures], [], [], undefined, { front: true }).scenarios.flatMap(({ problems }) => problems.map(({ kind }) => kind))).not.toContain('severalActs');
  });

  it('keeps a scenario of several acts in the total, and out of the semantic ones', () => {
    const twoActs = judged({
      actions: ['Close a session'],
      gherkin: [
        { text: 'the customer closes the session', role: 'action', semantic: true, line: 4, operation: 'ActorPerforms' },
        { text: 'the customer closes the session', role: 'action', semantic: true, line: 5, operation: 'ActorPerforms' },
      ],
    });

    expect(judgeScenarios([judged({ key: 'one' }), twoActs], [], ['Close a session'])).toMatchObject({ total: 2, semantic: 1 });
  });

  it('counts a semantic When that plays no declared use case as without use case: a raw request is none', () => {
    const rawRequest = judged({
      actions: ['GET /v1/restocks'],
      gherkin: [{ text: 'a customer calls GET /v1/restocks', role: 'action', semantic: true, operation: 'ActorPerforms', line: 5 }],
    });
    const declared = judged({ ...rawRequest, actions: ['Read an order', 'STOCK_RESERVED'] });

    expect(judgeScenarios([rawRequest], [], ['Read an order']).scenarios[0]?.problems).toEqual([{ kind: 'noUseCase', line: 5, text: 'a customer calls GET /v1/restocks' }]);
    expect(judgeScenarios([declared], [], ['Read an order']).complete).toBe(1);
  });

  it('counts a step without definition as such, not also as a classic step', () => {
    const scenario = judged({ gherkin: [{ text: 'each owner receives the receipt', role: 'outcome', semantic: false, line: 6 }] });

    expect(judgeScenarios([scenario], [{ feature, line: 6 }], []).scenarios[0]?.problems).toEqual([
      { kind: 'undefinedStep', line: 6, text: 'each owner receives the receipt' },
    ]);
  });

  it('points a missing @use-case tag at the line the analysis gives', () => {
    const scenario = judged({ useCaseRefusal: { cause: 'missing', line: 2, written: [], candidates: ['Close a notification'] } });

    expect(judgeScenarios([scenario], [], []).scenarios[0]?.problems).toEqual([{ kind: 'noUseCase', line: 2 }]);
  });

  it('leaves to check a tag naming a use case that does not fit: the run is refused, it is no step to complete', () => {
    const scenario = judged({ useCaseRefusal: { cause: 'unknown', line: 2, written: ['Nope'], candidates: [] } });

    expect(judgeScenarios([scenario], [], []).complete).toBe(1);
  });

  it('with a run, blames no effect on a scenario that failed: it stopped before the phrase that would have checked it, as the console says', () => {
    const runs = { [`${feature}:3`]: { status: 'failed', silentEffects: [{ system: 'cache:shop.carts' }] } };

    expect(judgeScenarios([judged()], [], [], runs).scenarios).toEqual([]);
  });

  // The default plan replays a way in one scenario: its gap is the scenario's, whichever of its runs left it.
  it('with a run, says a gap once for a scenario and its ways, and names the ways it showed in when another way did not leave it', () => {
    const withWays = judged({
      gherkin: [
        { text: 'a customer', role: 'context', semantic: true, line: 4 },
        { text: 'the customer reads the order', role: 'action', semantic: true, line: 5, ways: { ways: ['the current route', 'the legacy route'] } },
        { text: 'the response status is 200', role: 'outcome', semantic: true, line: 6 },
      ],
    });
    const runs = {
      [`${feature}:3`]: { status: 'passed', silentEffects: [{ system: 'db:orders' }] },
      [`${feature}:3 legacy`]: { status: 'passed', silentEffects: [{ system: 'db:orders' }], uncalledStubs: ['inventory GET /products'] },
    };
    const variants = { [`${feature}:3`]: [{ way: 'the legacy route', key: `${feature}:3 legacy` }] };

    const result = judgeScenarios([withWays], [], [], runs, undefined, variants);

    expect(result.scenarios[0]?.problems).toEqual([
      { kind: 'unassertedEffect', line: 5, detail: 'db:orders' },
      { kind: 'uncalledMock', line: 3, detail: 'inventory GET /products', ways: ['the legacy route'] },
    ]);
    expect(result.counts).toMatchObject({ unassertedEffect: 1, uncalledMock: 1 });
  });

  it('with a run, names no way for a gap when the other way of the scenario failed before it could be read', () => {
    const runs = {
      [`${feature}:3`]: { status: 'passed', silentEffects: [{ system: 'db:orders' }] },
      [`${feature}:3 legacy`]: { status: 'failed', silentEffects: [{ system: 'db:orders' }] },
    };
    const variants = { [`${feature}:3`]: [{ way: 'the legacy route', key: `${feature}:3 legacy` }] };

    expect(judgeScenarios([judged()], [], [], runs, undefined, variants).scenarios[0]?.problems).toEqual([{ kind: 'unassertedEffect', line: 5, detail: 'db:orders' }]);
  });

  it('with a run, adds the effects no Then checks at the When, and the mocks never called at the scenario', () => {
    const runs = {
      [`${feature}:3`]: {
        status: 'passed',
        silentEffects: [{ system: 'cache:shop.carts' }],
        uncalledStubs: ['inventory GET /products'],
      },
    };

    const result = judgeScenarios([judged()], [], [], runs);

    expect(result.measuredWithRun).toBe(true);
    expect(result.scenarios[0]?.problems).toEqual([
      { kind: 'unassertedEffect', line: 5, detail: 'cache:shop.carts' },
      { kind: 'uncalledMock', line: 3, detail: 'inventory GET /products' },
    ]);
  });

  // The Then looks at the right place with a verb that proves no write: the problem is said where it gets fixed.
  it('with a run, points an effect no Then checks at the Then that only read it as it stands, with the verb that checks it', () => {
    const reading = judged({
      gherkin: [
        { text: 'the customer adds a lamp', role: 'action', semantic: true, line: 5 },
        { text: 'the browser keeps the lamp', role: 'outcome', semantic: true, line: 6, systems: [{ key: 'storage:shop', mentioned: true, reads: 'storage:shop.cart' }] },
      ],
    });
    const runs = { [`${feature}:3`]: { status: 'passed', silentEffects: [{ system: 'storage:shop.cart', systemKey: 'storage:shop.cart', change: { kind: 'keptNow' as const, count: 1 } }] } };

    expect(judgeScenarios([reading], [], [], runs).scenarios[0]?.problems).toEqual([
      { kind: 'unassertedEffect', line: 6, text: 'the browser keeps the lamp', detail: 'storage:shop.cart', verb: 'changedIn' },
    ]);
  });

  it('with a run, says at the scenario a query its act called and no mock answered, no Given posing it', () => {
    const runs = { [`${feature}:3`]: { status: 'failed', unmockedQueries: [{ operation: 'catalog:products:readProduct' }] } };
    const result = judgeScenarios([judged({})], [], [], runs);

    expect(result.scenarios[0]?.problems).toContainEqual({ kind: 'unmockedQuery', line: 3, detail: 'catalog:products:readProduct' });
    expect(result.counts.unmockedQuery).toBe(1);
  });

  it('with a run, points a mock never called at the step that posed it, a step of the Background included (d15)', () => {
    const posing = judged({
      gherkin: [
        { text: 'the customer lives in France', role: 'context', semantic: false, line: 2, systems: [{ key: 'customers:profile:me' }] },
        { text: 'the customer places an order', role: 'action', semantic: true, line: 5 },
      ],
    });
    const runs = { [`${feature}:3`]: { uncalledStubs: ['customers:profile:me'] } };

    expect(judgeScenarios([posing], [], [], runs).scenarios[0]?.problems).toContainEqual({ kind: 'uncalledMock', line: 2, text: 'the customer lives in France', detail: 'customers:profile:me' });
  });

  it('with a run, points a failure of a whole system the act never met at the step that posed one of its operations (d15)', () => {
    const posing = judged({
      gherkin: [
        { text: 'the inventory is unavailable', role: 'context', semantic: true, line: 4, systems: [{ key: 'inventory:api:reserve' }, { key: 'inventory:api:release' }] },
        { text: 'the customer places an order', role: 'action', semantic: true, line: 5 },
      ],
    });
    const runs = { [`${feature}:3`]: { outages: [{ system: 'inventory:api', met: [], missed: ['inventory:api'] }] } };

    expect(judgeScenarios([posing], [], [], runs).scenarios[0]?.problems).toContainEqual({ kind: 'missedOutage', line: 4, text: 'the inventory is unavailable', detail: 'inventory:api' });
  });

  it('with a run, points a mock never called at each step that posed it (d15)', () => {
    const posing = judged({
      gherkin: [
        { text: 'the cart holds a book', role: 'context', semantic: false, line: 4, systems: [{ key: 'catalog:books:read' }] },
        { text: 'the cart holds a pen', role: 'context', semantic: false, line: 5, systems: [{ key: 'catalog:books:read' }] },
        { text: 'the catalog was read', role: 'outcome', semantic: true, line: 6, systems: [{ key: 'catalog:books:read' }] },
      ],
    });
    const runs = { [`${feature}:3`]: { uncalledStubs: ['catalog:books:read'] } };

    expect(judgeScenarios([posing], [], [], runs).scenarios[0]?.problems.filter((problem) => problem.kind === 'uncalledMock')).toEqual([
      { kind: 'uncalledMock', line: 4, text: 'the cart holds a book', detail: 'catalog:books:read' },
      { kind: 'uncalledMock', line: 5, text: 'the cart holds a pen', detail: 'catalog:books:read' },
    ]);
  });

  it('with a run, adds a failure posed the act never met, at the step that posed it, apart from the mocks never called (d27)', () => {
    const posing = judged({
      gherkin: [
        { text: 'inventory is unavailable', role: 'context', semantic: true, line: 4, systems: [{ key: 'inventory:reservations' }] },
        { text: 'the customer places an order', role: 'action', semantic: true, line: 5 },
      ],
    });
    const runs = { [`${feature}:3`]: { outages: [{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }] } };

    expect(judgeScenarios([posing], [], [], runs).scenarios[0]?.problems).toEqual([
      { kind: 'missedOutage', line: 4, text: 'inventory is unavailable', detail: 'inventory:reservations' },
    ]);
  });

  it('counts each kind once per scenario, and the complete ones out of all', () => {
    const twoGivens = judged({
      key: `${feature}:10`,
      line: 10,
      gherkin: [
        { text: 'a first fixture', role: 'context', semantic: false, line: 11 },
        { text: 'a second fixture', role: 'context', semantic: false, line: 12 },
      ],
    });

    const result = judgeScenarios([judged(), twoGivens], [], []);

    expect(result).toMatchObject({ total: 2, complete: 1 });
    expect(result.counts).toEqual({ noUseCase: 0, classicGiven: 1, classicThen: 0, undefinedStep: 0, severalActs: 0, unassertedEffect: 0, uncalledMock: 0, missedOutage: 0, unmockedQuery: 0, earlyEmptiness: 0 });
  });

  it('counts as semantic a scenario the report reads whole, even with a gap its run found in the test', () => {
    const classic = judged({ key: `${feature}:10`, line: 10, gherkin: [{ text: 'a fixture', role: 'context', semantic: false, line: 11 }] });
    const unasserted = judged({ key: `${feature}:20`, line: 20 });
    const undefinedOne = judged({ key: `${feature}:30`, line: 30, gherkin: [{ text: 'a step nobody wrote', role: 'context', semantic: true, line: 31 }] });
    const runs = { [`${feature}:20`]: { silentEffects: [{ system: 'bus:orders' }], uncalledStubs: ['accounts GET /orders'] } };

    const result = judgeScenarios([judged(), classic, unasserted, undefinedOne], [{ feature, line: 31 }], [], runs);

    expect(result).toMatchObject({ total: 4, complete: 1, semantic: 2 });
  });
});

describe('an emptiness true from the first read', () => {
  it('is a gap of the test, said at its step', () => {
    const runs = { [`${feature}:3`]: { status: 'passed', earlyEmptiness: [{ line: 6, text: 'nothing is saved' }] } };
    const result = judgeScenarios([judged()], [], [], runs);

    expect(result.scenarios[0]?.problems).toContainEqual({ kind: 'earlyEmptiness', line: 6, text: 'nothing is saved', detail: 'nothing is saved' });
    expect(result.counts.earlyEmptiness).toBe(1);
  });
});

describe('the families of problems, by their consequence', () => {
  it('ranges each kind in exactly one family', () => {
    const ranged = Object.values(INCOMPLETENESS_FAMILIES).flat();

    expect([...ranged].sort()).toEqual([...INCOMPLETENESS_KINDS].sort());
  });

  // The family a reader opens from the home's "to migrate" is the exact complement of the semantic gauge.
  it('tells apart what keeps a scenario from being semantic and what a run finds missing in its test', () => {
    expect(INCOMPLETENESS_FAMILIES).toEqual({
      testGaps: ['unassertedEffect', 'uncalledMock', 'missedOutage', 'unmockedQuery', 'earlyEmptiness'],
      outOfCoverage: ['undefinedStep', 'classicGiven', 'classicThen', 'noUseCase', 'severalActs'],
    });
  });
});

describe('a scenario whose When makes gestures only', () => {
  const gestures = judged({
    gherkin: [{ text: 'a customer opens the menu', role: 'action', semantic: true, operation: 'ActorInteractsWithUI', line: 5 }],
  });

  it('is without use case on a back', () => {
    expect(judgeScenarios([gestures], [], []).scenarios[0]?.problems).toEqual([{ kind: 'noUseCase', line: 5, text: 'a customer opens the menu' }]);
  });
});
