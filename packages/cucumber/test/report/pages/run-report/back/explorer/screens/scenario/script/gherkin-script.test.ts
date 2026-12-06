import { describe, expect, it } from 'vitest';
import { gherkinScriptOf, scriptScreenOf, type ScriptRun, type ScriptScenario } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/script/script-view';
import { statusSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';
import { inEnglish } from '../../../../home/in-english';

const apis = [{ system: 'customers:directory', backend: 'customers', view: 'directory', endpoints: [{ key: 'customers:directory:getCustomer', operation: 'Get a user' }] }];
const context = { apis, actorKinds: { customer: 'human', billing: 'service' } };

const places: ScriptScenario = {
  key: 'place:3',
  label: 'places an order',
  actions: ['POST /v1/orders'],
  actors: ['customer', 'auditor', 'Bob'],
  inputs: [],
  effects: [],
  outcomes: [],
  failures: [],
  gherkin: [
    { text: 'Given the customer Alice exists', role: 'context', semantic: true, systems: [{ key: 'customers:directory:getCustomer' }] },
    { text: 'And the stock holds 3 items', role: 'context', semantic: true, systems: [{ key: 'db:stock.item' }, { key: 'orders:getOrderItems' }] },
    { text: 'When the auditor places an order for Bob', role: 'action', semantic: false, systems: [] },
    { text: 'Then a confirmation is mailed', role: 'outcome', semantic: true, systems: [{ key: 'mail:outbox' }, { key: 'mail:audit', absent: true }] },
    { text: 'Then the order is stored', role: 'outcome', semantic: true, legacy: true, systems: [{ key: 'db:orders' }] },
    { text: '* a note by billing', semantic: true },
    { text: 'When the customer confirms', role: 'action', semantic: true, systems: [{ key: 'carrier:api' }] },
  ],
};

const run: ScriptRun = {
  status: 'failed',
  steps: [
    { text: 'Given the customer Alice exists', status: 'passed' },
    { text: 'And the stock holds 3 items', status: 'passed' },
    { text: 'When the auditor places an order for Bob', status: 'passed' },
    { text: 'Then a confirmation is mailed', status: 'failed', message: 'expected one mail, got none' },
    { text: 'Then the order is stored', status: 'skipped' },
    { text: '* a note by billing', status: 'undefined' },
  ],
  consumedQueries: [{ system: 'customers:directory:getCustomer', samples: ['user'] }],
  seededStates: [
    { system: 'db:stock.item', samples: ['stock'] },
    { system: 'db:stock.item.extra', samples: ['extra'] },
  ],
  observedEffects: [
    { system: 'mail:outbox:send', samples: ['mail'] },
    { system: 'mail:outbox → orderShare', samples: ['share'] },
    { system: 'mail:audit:send', samples: ['audit'] },
  ],
  silentEffects: [
    { system: 'mail:outbox:send', samples: ['again'] },
    { system: 'db:orders / db:orders.order', samples: ['row'] },
  ],
};

describe('a line that checks what the screen shows', () => {
  it('gives the element the payload its state check read', () => {
    const shows: ScriptScenario = { ...places, gherkin: [{ text: 'Then the addresses panel is shown', role: 'outcome', semantic: true, systems: [{ key: 'dom:account::addresses' }] }] };
    const read = { system: 'dom:account::addresses', samples: ['{"text":"Delivery addresses"}'], step: 0 };

    const [line] = gherkinScriptOf(shows, { ...run, screenReads: [read] }, context).lines;

    expect(line?.systems[0]?.payloads).toEqual([read]);
  });

  it('gives two lines reading one element each what its own check read', () => {
    const button = { key: 'dom:/products/:sku::postReviewButton' };
    const twice: ScriptScenario = {
      ...places,
      gherkin: [
        { text: 'Then the review cannot be posted yet', role: 'outcome', semantic: true, systems: [button] },
        { text: 'When the customer gives it 5 stars', role: 'action', semantic: true },
        { text: 'Then the review can be posted', role: 'outcome', semantic: true, systems: [button] },
      ],
    };
    const before = { system: button.key, samples: ['{"enabled":false}'], step: 0 };
    const after = { system: button.key, samples: ['{"enabled":true}'], step: 2 };

    const lines = gherkinScriptOf(twice, { ...run, screenReads: [before, after] }, context).lines;

    expect([lines[0]?.systems[0]?.payloads, lines[2]?.systems[0]?.payloads]).toEqual([[before], [after]]);
  });
});

describe('the Gherkin script of a scenario', () => {
  it('boxes the declared actors and those of the scenario, the longest first', () => {
    expect(gherkinScriptOf(places, run, context).actorTokens).toEqual(['customer', 'billing', 'auditor', 'Bob']);
  });

  it('writes each line with its keyword, its outcome, its warnings, its systems and their payloads', () => {
    expect(inEnglish(gherkinScriptOf(places, run, context).lines)).toEqual([
      {
        keyword: 'Given',
        role: 'context',
        text: 'Given the customer Alice exists',
        outcome: { status: 'passed' },
        warnings: [],
        systems: [{ key: 'customers:directory:getCustomer', heading: { backend: 'customers', sub: 'directory' }, absent: false, payloads: [run.consumedQueries![0]] }],
        touchesCore: false,
      },
      {
        keyword: 'And',
        role: 'context',
        text: 'And the stock holds 3 items',
        outcome: { status: 'passed' },
        warnings: [],
        systems: [
          { key: 'db:stock.item', heading: { title: 'stock', sub: 'item' }, absent: false, payloads: [run.seededStates![0]] },
          { key: 'orders:getOrderItems', heading: { title: 'orders', sub: 'getOrderItems' }, absent: false, payloads: [] },
        ],
        touchesCore: false,
      },
      {
        keyword: 'When',
        role: 'action',
        text: 'When the auditor places an order for Bob',
        outcome: { status: 'passed' },
        warnings: [
          { kind: 'sem', message: 'This step is attached to no semantic definition. Its keyword tells the library whether it sets the scenario up, performs an action or checks a result. It lacks, however, what is specific to this step: the state and the system concerned for a Given, the actor and the use case for a When, or the fact checked for a Then.' },
          { kind: 'actor', message: 'Unclassified actor: “auditor” has no recognised type. Enrich its actor declaration so that it enters the rights matrix.' },
          { kind: 'actor', message: 'Unclassified actor: “Bob” has no recognised type. Enrich its actor declaration so that it enters the rights matrix.' },
        ],
        systems: [],
        touchesCore: true,
      },
      {
        keyword: 'Then',
        role: 'outcome',
        text: 'Then a confirmation is mailed',
        outcome: { status: 'failed', message: 'expected one mail, got none' },
        warnings: [],
        systems: [
          { key: 'mail:outbox', heading: { title: 'outbox', sub: '' }, absent: false, payloads: [run.observedEffects![0], run.observedEffects![1]] },
          { key: 'mail:audit', heading: { title: 'audit', sub: '' }, absent: true, payloads: [] },
        ],
        touchesCore: false,
      },
      {
        keyword: 'And',
        role: 'outcome',
        text: 'Then the order is stored',
        outcome: { status: 'skipped' },
        warnings: [
          { kind: 'sem', message: 'This step was played with its .forLegacyScenarios callback because the scenario still holds a classic step. The library cannot analyse the operations of this callback.' },
        ],
        systems: [{ key: 'db:orders', heading: { title: 'orders', sub: '' }, absent: false, payloads: [run.silentEffects![1]] }],
        touchesCore: false,
      },
      { keyword: '*', text: '* a note by billing', outcome: { status: 'undefined' }, warnings: [], systems: [], touchesCore: false },
      {
        keyword: 'When',
        role: 'action',
        text: 'When the customer confirms',
        warnings: [],
        systems: [{ key: 'carrier:api', heading: { title: 'carrier', sub: 'api' }, absent: false, payloads: [] }],
        touchesCore: false,
      },
    ]);
  });

  // The incomplete view counts a classic Given as keeping the scenario from being semantic: the script says it at its line.
  it('warns on a classic Given as on a classic When or Then', () => {
    const notMigrated: ScriptScenario = {
      ...places,
      actors: ['customer'],
      gherkin: [
        { text: 'Given the stock holds 3 items', role: 'context', semantic: false, systems: [] },
        { text: 'When the customer confirms', role: 'action', semantic: true, systems: [] },
        { text: 'Then the order is stored', role: 'outcome', semantic: false, systems: [] },
      ],
    };

    expect(inEnglish(gherkinScriptOf(notMigrated, undefined, context).lines.map((line) => line.warnings))).toEqual([
      [{ kind: 'sem', message: 'This step is attached to no semantic definition. Its keyword tells the library whether it sets the scenario up, performs an action or checks a result. It lacks, however, what is specific to this step: the state and the system concerned for a Given, the actor and the use case for a When, or the fact checked for a Then.' }],
      [],
      [{ kind: 'sem', message: 'This step is attached to no semantic definition. Its keyword tells the library whether it sets the scenario up, performs an action or checks a result. It lacks, however, what is specific to this step: the state and the system concerned for a Given, the actor and the use case for a When, or the fact checked for a Then.' }],
    ]);
  });

  it('marks every line passed for a run that passed without keeping its steps, none without a run', () => {
    expect([
      gherkinScriptOf(places, { status: 'passed' }, context).lines.map((line) => line.outcome),
      gherkinScriptOf(places, undefined, context).lines.map((line) => [line.outcome, line.systems.map((system) => system.payloads.length)]),
    ]).toEqual([
      [{ status: 'passed' }, { status: 'passed' }, { status: 'passed' }, { status: 'passed' }, { status: 'passed' }, { status: 'passed' }, { status: 'passed' }],
      [
        [undefined, [0]],
        [undefined, [0, 0]],
        [undefined, []],
        [undefined, [0, 0]],
        [undefined, [0]],
        [undefined, []],
        [undefined, [0]],
      ],
    ]);
  });
});

describe('the screen of the Gherkin script', () => {
  it('says each line under the Box: its mark, its keyword, its actors, its warnings, its systems, the core and its error', () => {
    expect(scriptScreenOf(places, run, context, false, statusSaidOf)).toEqual({
  title: null,
  heading: { key: 'explore.scenario.asWritten' },
  empty: null,
  lines: [
    {
      mark: { glyph: '✓', tone: 'pass', title: { key: 'status.passed' } },
      keyword: 'Given',
      role: 'context',
      parts: [
        { text: 'Given the ', actor: false },
        { text: 'customer', actor: true },
        { text: ' Alice exists', actor: false },
      ],
      warnings: null,
      state: null,
      systems: [
        { key: 'customers:directory:getCustomer', title: 'Customers', sub: 'directory', absent: false, payloads: [{ system: 'customers:directory:getCustomer', samples: ['user'] }] },
      ],
      core: null,
      error: null,
    },
    {
      mark: { glyph: '✓', tone: 'pass', title: { key: 'status.passed' } },
      keyword: 'And',
      role: 'context',
      parts: [{ text: 'And the stock holds 3 items', actor: false }],
      warnings: null,
      state: null,
      systems: [
        { key: 'db:stock.item', title: 'stock', sub: 'item', absent: false, payloads: [{ system: 'db:stock.item', samples: ['stock'] }] },
        { key: 'orders:getOrderItems', title: 'orders', sub: 'getOrderItems', absent: false, payloads: [] },
      ],
      core: null,
      error: null,
    },
    {
      mark: { glyph: '✓', tone: 'pass', title: { key: 'status.passed' } },
      keyword: 'When',
      role: 'action',
      parts: [
        { text: 'When the ', actor: false },
        { text: 'auditor', actor: true },
        { text: ' places an order for ', actor: false },
        { text: 'Bob', actor: true },
      ],
      warnings: {
        items: [
          { kind: 'sem', message: { key: 'gherkin.warn.semantic' } },
          { kind: 'actor', message: { key: 'gherkin.warn.actor', params: { actor: 'auditor' } } },
          { kind: 'actor', message: { key: 'gherkin.warn.actor', params: { actor: 'Bob' } } },
        ],
        example: { key: 'gherkin.example.action' },
      },
      state: null,
      systems: [],
      core: { key: 'gherkin.towardCore' },
      error: null,
    },
    {
      mark: { glyph: '✗', tone: 'fail', title: { key: 'status.failed' } },
      keyword: 'Then',
      role: 'outcome',
      parts: [{ text: 'Then a confirmation is mailed', actor: false }],
      warnings: null,
      state: 'failed',
      systems: [
        {
          key: 'mail:outbox',
          title: 'outbox',
          sub: null,
          absent: false,
          payloads: [
            { system: 'mail:outbox:send', samples: ['mail'] },
            { system: 'mail:outbox → orderShare', samples: ['share'] },
          ],
        },
        { key: 'mail:audit', title: 'audit', sub: null, absent: true, payloads: [] },
      ],
      core: null,
      error: 'expected one mail, got none',
    },
    {
      mark: { glyph: '○', tone: 'skip', title: { key: 'gherkin.notRun' } },
      keyword: 'And',
      role: 'outcome',
      parts: [{ text: 'Then the order is stored', actor: false }],
      warnings: { items: [{ kind: 'sem', message: { key: 'gherkin.warn.legacy' } }], example: { key: 'gherkin.example.outcome' } },
      state: 'skipped',
      systems: [
        { key: 'db:orders', title: 'orders', sub: null, absent: false, payloads: [{ system: 'db:orders / db:orders.order', samples: ['row'] }] },
      ],
      core: null,
      error: null,
    },
    {
      mark: { glyph: '?', tone: 'other', title: { key: 'status.undefined' } },
      keyword: '*',
      role: null,
      parts: [
        { text: '* a note by ', actor: false },
        { text: 'billing', actor: true },
      ],
      warnings: null,
      state: null,
      systems: [],
      core: null,
      error: null,
    },
    {
      mark: null,
      keyword: 'When',
      role: 'action',
      parts: [
        { text: 'When the ', actor: false },
        { text: 'customer', actor: true },
        { text: ' confirms', actor: false },
      ],
      warnings: null,
      state: null,
      systems: [{ key: 'carrier:api', title: 'carrier', sub: 'api', absent: false, payloads: [] }],
      core: null,
      error: null,
    },
  ],
});
  });

  it('gives a classic step the example of its own role: a Given, a When or a Then made semantic', () => {
    const classic: ScriptScenario = {
      ...places,
      actors: ['customer'],
      gherkin: [
        { text: 'Given the stock holds 3 items', role: 'context', semantic: false, systems: [] },
        { text: 'When the customer confirms', role: 'action', semantic: false, systems: [] },
        { text: 'Then the order is stored', role: 'outcome', semantic: false, systems: [] },
      ],
    };

    expect(scriptScreenOf(classic, undefined, context, false, statusSaidOf).lines.map((line) => line.warnings?.example)).toEqual([
      { key: 'gherkin.example.context' },
      { key: 'gherkin.example.action' },
      { key: 'gherkin.example.outcome' },
    ]);
  });

  it('titles the script of a hole by the name of the scenario, and says a scenario without a step', () => {
    expect([scriptScreenOf({ ...places, label: '[orders]:  places an order', gherkin: [] }, undefined, context, true, statusSaidOf), scriptScreenOf({ ...places, label: undefined }, undefined, context, true, statusSaidOf).title]).toEqual([
  {
    title: 'Places an order',
    heading: null,
    lines: [],
    empty: { key: 'gherkin.noStep' },
  },
  '',
]);
  });
});

// cancel-order.feature: a Background of `Given` and `And`, then a scenario that opens on its own `Given`.
describe('the keyword of each line of the script', () => {
  const written: ScriptScenario = {
    ...places,
    line: 12,
    gherkin: [
      { text: 'Alice is a customer', line: 9, keyword: 'Given', role: 'context' },
      { text: 'Alice has an order', line: 10, keyword: 'And', role: 'context' },
      { text: 'inventory can release the stock', line: 13, keyword: 'Given', role: 'context' },
      { text: 'Alice cancels the order', line: 14, keyword: 'When', role: 'action' },
      { text: 'Alice receives 200', line: 15, keyword: 'Then', role: 'outcome' },
      { text: 'the order is cancelled', line: 16, keyword: 'But', role: 'outcome' },
    ],
  };

  it('is the one the feature writes, a Given after the Background staying a Given and a But a But', () => {
    expect(gherkinScriptOf(written, undefined, context).lines.map((line) => line.keyword)).toEqual(['Given', 'And', 'Given', 'When', 'Then', 'But']);
  });

  it('is told by the role for a model that keeps no keyword, the scenario starting anew after its Background', () => {
    const unworded = { ...written, gherkin: written.gherkin?.map(({ keyword: _keyword, ...step }) => step) };

    expect(gherkinScriptOf(unworded, undefined, context).lines.map((line) => line.keyword)).toEqual(['Given', 'And', 'Given', 'When', 'Then', 'And']);
  });
});


describe('the steps of a scenario that did not run', () => {
  const unrunOf = (scenarioRun: ScriptRun) =>
    scriptScreenOf(places, scenarioRun, context, false, statusSaidOf)
      .lines.slice(0, 3)
      .map((line) => line.mark?.title);
  const everyStepSkipped = (places.gherkin ?? []).slice(0, 3).map(({ text }) => ({ text, status: 'skipped' }));

  it('says the scenario was skipped when it was: no step of it failed', () => {
    expect(unrunOf({ status: 'skipped', steps: everyStepSkipped })).toEqual([
      { key: 'gherkin.notRunScenarioSkipped' },
      { key: 'gherkin.notRunScenarioSkipped' },
      { key: 'gherkin.notRunScenarioSkipped' },
    ]);
  });

  it('says the run stopped before the scenario when Cucumber never started it', () => {
    expect(unrunOf({ status: 'skipped', notStarted: true, steps: everyStepSkipped })).toEqual([
      { key: 'gherkin.notRunScenarioNotStarted' },
      { key: 'gherkin.notRunScenarioNotStarted' },
      { key: 'gherkin.notRunScenarioNotStarted' },
    ]);
  });

  it('says an earlier step failed when one did', () => {
    expect(scriptScreenOf(places, run, context, false, statusSaidOf).lines.find((line) => line.state === 'skipped')?.mark?.title).toEqual({ key: 'gherkin.notRun' });
  });

  it('says the scenario stopped before them when no earlier step failed, as after a hook that failed', () => {
    expect(unrunOf({ status: 'failed', steps: everyStepSkipped })).toEqual([
      { key: 'gherkin.notRunScenarioStopped' },
      { key: 'gherkin.notRunScenarioStopped' },
      { key: 'gherkin.notRunScenarioStopped' },
    ]);
  });
});

describe('the When of a scenario that plays no use case', () => {
  it('leads to no use case, as the core of its Box names none: its gestures are its own core', () => {
    const gesturesOnly: ScriptScenario = { ...places, actions: [] };

    expect(scriptScreenOf(gesturesOnly, run, context, false, statusSaidOf).lines.map((line) => line.core)).toEqual(places.gherkin!.map(() => null));
  });

  it('leads to the use case of a scenario that plays one', () => {
    expect(scriptScreenOf(places, run, context, false, statusSaidOf).lines.filter((line) => line.core !== null).map((line) => line.keyword)).toEqual(['When']);
  });
});
