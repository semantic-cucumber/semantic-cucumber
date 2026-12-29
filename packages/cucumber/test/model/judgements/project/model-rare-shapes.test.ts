import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import type { CheckResult } from '../../../../src/model/check';
import type { OutboundEffect, ScenarioModel } from '../../../../src/model/scenario-model';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { buildReportModel } from '../../../../src/model/judgements/project/model';

function scenario(over: Partial<ScenarioModel>): ScenarioModel {
  return {
    feature: 'test/integration/features/order/x.feature',
    scenario: 'a scenario',
    line: 1,
    actors: [],
    actions: [],
    outcomes: [],
    entities: [],
    actorSettings: [],
    resourceScope: [],
    resourceScopeExplicit: false,
    writes: [],
    dependencies: [],
    ...over,
    key: over.key ?? scenarioKey(over.feature ?? 'test/integration/features/order/x.feature', over.line ?? 1, over.scenario ?? 'a scenario'),
  };
}

function resultOf(models: ScenarioModel[], actions: unknown[] = [], over: Partial<CheckResult> = {}): CheckResult {
  return { models, actions, featureFiles: 0, stepFiles: 0, ...over } as unknown as CheckResult;
}

const runOf = (played: ScenarioModel, over: Partial<ScenarioRun> = {}): ScenarioRun => ({
  feature: played.feature,
  scenario: played.scenario,
  line: played.line,
  status: 'passed',
  durationMs: 1,
  ...over,
});

describe('a run that played no scenario', () => {
  it('judges the checklist of a use case no scenario wrote as no run does: it proves nothing, not even that nothing played', () => {
    const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [{ method: 'POST', path: '/orders/:id/cancel' }] };
    const declared = resultOf([], [cancelOrder]);
    const casesOf = (runs?: ScenarioRun[]) => buildReportModel(declared, { runs }).actions.find((action) => action.name === 'Cancel an order')?.cases;

    expect(casesOf([])).toEqual(casesOf(undefined));
    expect(casesOf([])?.some((entry) => entry.proof !== undefined)).toBe(false);
  });
});

describe('the use cases the corpus counts', () => {
  it('counts the declared use cases only, not an action a scenario plays without declaring it', () => {
    const placeOrder = { name: 'placeOrder', description: 'Place an order', routes: [{ method: 'POST', path: '/orders' }] };
    const model = buildReportModel(
      resultOf(
        [scenario({ actors: ['customer'], actions: ['Place an order'], line: 1 }), scenario({ actors: ['customer'], actions: ['Read an order'], line: 2, scenario: 'another scenario' })],
        [placeOrder],
      ),
    );

    expect(model.corpus).toMatchObject({ actions: 2, useCases: 1 });
  });

  it('keeps a declared use case described as a request a use case, not a request no use case names', () => {
    const listOrders = { name: 'listOrders', description: 'GET /orders', routes: [{ method: 'GET', path: '/orders' }] };
    const model = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['GET /orders'] })], [listOrders]));

    expect(model.actions.map((action) => [action.name, action.constant])).toEqual([['GET /orders', 'listOrders']]);
    expect(model.rawRequests).toEqual([]);
  });
});

describe('the contexts of a read beyond the declared scope', () => {
  it('grants a read out of scope whose response held something a possible leak, as its rights do, whatever moved', () => {
    const readOthers = scenario({
      scenario: 'The warehouse of another account is not shown',
      actors: ['customer'],
      actions: ['Show a warehouse'],
      outcomes: ['200'],
      resourceScope: ['another account'],
      resourceScopeExplicit: true,
    });
    const showWarehouse = { name: 'showWarehouse', description: 'Show a warehouse', routes: [{ method: 'GET', path: '/warehouses/:id' }] };
    const outOfScope: ScenarioRun['scopedActs'] = [
      { actor: 'customer', actorScopes: ["the customer's account"], targets: [{ resource: 'w-1', scopes: ['another account'] }], status: 200, emptyResponse: false },
    ];
    const action = buildReportModel(resultOf([readOthers], [showWarehouse]), { runs: [runOf(readOthers, { scopedActs: outOfScope })] }).actions[0];

    expect(action?.rights).toEqual([{ actor: 'customer', grant: 'possibleLeak', reason: null }]);
    expect(action?.contexts[0]?.outcomes).toEqual([{ code: '200', grant: 'possibleLeak', reason: null }]);
  });
});

describe('the capture of a page', () => {
  it('is taken from a scenario that passed rather than from one that failed before it', () => {
    const tasksPage = { variable: 'TasksPage', kind: 'page' as const, route: '/tasks', role: 'CONTENT', regions: [], targets: [] };
    const frame = { moment: 'outcome' as const, url: 'http://h/tasks', viewport: { width: 1, height: 1 }, scroll: { x: 0, y: 0 }, snapshot: null, step: 0 };
    const failed = scenario({ scenario: 'fails first', line: 1 });
    const passed = scenario({ scenario: 'passes next', line: 2 });
    const model = buildReportModel(resultOf([failed, passed], [], { pages: [tasksPage] } as Partial<CheckResult>), { runs: [
      runOf(failed, { status: 'failed', replay: [frame] }),
      runOf(passed, { replay: [frame] }),
    ] });

    expect(model.pages[0]?.capture).toEqual({ scenario: passed.key, frame: 0 });
  });
});

describe('a run on several stacks', () => {
  it('counts on each stack the expected cases the score counts, not a case only observed', () => {
    const orderConfirmed = { name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', domain: 'notification', line: 1 };
    const mailConfirmation = { name: 'mailConfirmation', description: 'Mail the order confirmation', routes: [], message: 'orderConfirmed', domain: 'notification' };
    const mailed: OutboundEffect = { system: 'mail', label: 'Mail', family: 'mail', icon: '✉️' };
    const triggering = (over: Partial<ScenarioModel>): ScenarioModel =>
      scenario({ events: ['OrderConfirmed'], actions: ['Mail the order confirmation'], triggered: ['Mail the order confirmation'], ...over });
    const then = (system: object) => [{ text: 'then', role: 'outcome', semantic: true, systems: [system] }] as ScenarioModel['gherkin'];
    const nominal = triggering({ scenario: 'mails the confirmation', line: 1, writes: [mailed], gherkin: then({ key: 'mail', family: 'mail', reading: 'change' }) });
    const rejected = triggering({ scenario: 'an unknown order is rejected', line: 2, gherkin: then({ key: 'mail', family: 'mail', absent: true }) });
    const model = buildReportModel(resultOf([nominal, rejected], [mailConfirmation], { events: [orderConfirmed] } as Partial<CheckResult>), { runs: [
      runOf(nominal, { stack: 'mysql' }),
      runOf(rejected, { stack: 'mysql' }),
      runOf(nominal, { stack: 'postgres' }),
    ] });

    expect(model.synthesis.score.totalCases).toBe(1);
    expect(model.execution?.matrix?.coverage).toEqual({ mysql: { covered: 1, total: 1 }, postgres: { covered: 1, total: 1 } });
  });

});

describe('the response of a scenario, on each stack', () => {
  it('judges, on each stack, the code the act got against the one the scenario expects', () => {
    const reads = scenario({ scenario: 'a customer reads the account details', line: 11, outcomes: ['200'] });
    const model = buildReportModel(resultOf([reads]), {
      runs: [
        runOf(reads, { stack: 'mysql', answeredActs: [{ useCase: 'Read my account', status: 200 }] }),
        runOf(reads, { stack: 'postgres', status: 'failed', answeredActs: [{ useCase: 'Read my account', status: 404 }] }),
      ],
    });

    expect(Object.entries(model.execution?.byScenario ?? {}).map(([key, run]) => [key.includes('postgres') ? 'postgres' : 'mysql', run.response])).toEqual([
      ['postgres', { expected: ['200'], received: '404', unexpected: true }],
      ['mysql', { expected: ['200'], received: '200', unexpected: false }],
    ]);
  });

  it('says no answer for a failed run that got no code, rather than nothing', () => {
    const reads = scenario({ scenario: 'a customer reads the account details', line: 11, outcomes: ['200'] });
    const model = buildReportModel(resultOf([reads]), { runs: [runOf(reads, { status: 'failed' })] });

    expect(Object.values(model.execution?.byScenario ?? {}).map((run) => run.response)).toStrictEqual([{ expected: ['200'], unexpected: false }]);
  });

  it('judges nothing for a run that kept no code, as a run of an older version', () => {
    const reads = scenario({ scenario: 'a customer reads the account details', line: 11, outcomes: ['200'] });
    const model = buildReportModel(resultOf([reads]), { runs: [runOf(reads)] });

    expect(Object.values(model.execution?.byScenario ?? {}).map((run) => run.response)).toEqual([undefined]);
  });
});

// Writing its first scenario made the total grow by its five cases and the proven by one: the coverage fell.
describe('a declared HTTP use case no scenario plays yet', () => {
  const cancelOrder = { name: 'cancelOrder', description: 'Cancel an order', routes: [{ method: 'POST', path: '/orders/:id/cancel' }], access: 'authenticated' };
  const expectedCases = (model: ReturnType<typeof buildReportModel>) => model.actions.find((action) => action.name === 'Cancel an order')?.cases.filter((entry) => entry.expected).length;

  it('brings its expected cases to the total before any scenario plays it, as many as once one does', () => {
    const before = buildReportModel(resultOf([], [cancelOrder]));
    const after = buildReportModel(resultOf([scenario({ actors: ['customer'], actions: ['Cancel an order'], outcomes: ['200'] })], [cancelOrder]));

    expect(expectedCases(before)).toBeGreaterThan(0);
    expect(expectedCases(before)).toBe(expectedCases(after));
  });
});
