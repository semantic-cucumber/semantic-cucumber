import { describe, expect, it } from 'vitest';
import type { Incompleteness } from '../../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import { domainRuleExampleOf, incompleteBoxTitleOf, incompleteExampleOf, incompleteScreenOf, type IncompletePageState } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-view';
import { incompleteAddressOf, incompleteFilterOfAddress, incompleteListOf, offersIncompleteView, peekOf, type IncompleteScreenInput, type IncompleteScreenState, type IncompleteSourceScenario } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-list';
import { readableLabel } from '../../../../../../../../src/report/ui/text/labels';
import { inEnglish } from '../../../home/in-english';

const counts = {
  noUseCase: 0,
  classicGiven: 3,
  classicThen: 1,
  undefinedStep: 0,
  severalActs: 0,
  unassertedEffect: 1,
  uncalledMock: 1,
  missedOutage: 1, unmockedQuery: 0, earlyEmptiness: 0,
};

const incompleteness: Incompleteness = {
  measuredWithRun: true,
  total: 6,
  complete: 2,
  semantic: 3,
  counts,
  scenarios: [
    {
      key: 'order/place.feature:5|Places an order',
      problems: [
        {
          kind: 'missedOutage',
          line: 7,
          text: 'the catalog is down',
          detail: 'catalog',
        },
        { kind: 'classicGiven', line: 6, text: 'a cart holds a book' },
        {
          kind: 'uncalledMock',
          line: 2,
          text: 'the customer lives in France',
          detail: 'accounts GET /profile',
        },
      ],
    },
    {
      key: 'order/read.feature:3|Reads an order',
      problems: [{ kind: 'unassertedEffect', line: 4, detail: 'mailbox' }],
    },
    {
      key: 'ping.feature:1|Pings',
      problems: [
        { kind: 'classicThen', line: 3, text: 'the answer is pong' },
        { kind: 'classicGiven', line: 2, text: 'a ping' },
      ],
    },
    {
      key: 'gone.feature:1|Gone',
      problems: [{ kind: 'classicGiven', line: 2, text: 'a ghost' }],
    },
  ],
};

const scenarios: IncompleteSourceScenario[] = [
  {
    key: 'order/place.feature:5|Places an order',
    label: 'places an order',
    feature: 'features/order/place.feature',
    line: 5,
    domain: 'order',
    gherkin: [
      {
        text: 'the customer lives in France',
        line: 2,
        role: 'context',
        keyword: 'Given',
      },
      {
        text: 'a cart holds a book',
        line: 6,
        role: 'context',
        keyword: 'Given',
      },
      { text: 'the catalog is down', line: 7, role: 'context', keyword: 'And' },
      {
        text: 'the customer places an order',
        line: 8,
        role: 'action',
        keyword: 'When',
      },
      {
        text: 'the order is refused',
        line: 9,
        role: 'outcome',
        keyword: 'Then',
      },
    ],
  },
  {
    key: 'order/read.feature:3|Reads an order',
    scenario: 'Reads an order',
    feature: 'features/order/read.feature',
    line: 3,
    domain: 'order',
    gherkin: [
      {
        text: 'the customer reads an order',
        line: 4,
        role: 'action',
        keyword: 'When',
      },
      { text: 'the order is shown', line: 5, role: 'outcome', keyword: 'Then' },
    ],
  },
  {
    key: 'ping.feature:1|Pings',
    label: 'Pings',
    feature: 'features/ping.feature',
    line: 1,
    gherkin: [
      { text: 'a ping', line: 2, role: 'context', keyword: 'Given' },
      { text: 'the answer is pong', line: 3, role: 'outcome', keyword: 'Then' },
    ],
  },
  {
    key: 'order/list.feature:1|Lists the orders',
    label: 'Lists the orders',
    feature: 'features/order/list.feature',
    line: 1,
    domain: 'order',
    gherkin: [
      {
        text: 'the orders are listed',
        line: 2,
        role: 'outcome',
        keyword: 'Then',
      },
    ],
  },
];

const runs: IncompleteScreenInput['runs'] = {
  'order/read.feature:3|Reads an order': {
    silentEffects: [
      { system: 'mailbox', samples: [{ to: 'ada@example.com' }] },
      { system: 'mailbox', samples: [] },
      { system: 'orders', samples: [{ id: 1 }] },
    ],
  },
};

const input: IncompleteScreenInput = {
  incompleteness,
  scenarios,
  runs,
  runEndedAt: '2026-10-30T09:15:00.000Z',
};
const noFilter: IncompleteScreenState = {
  family: '',
  kind: '',
  order: 'problemsDesc',
};
const screenOf = (state: Partial<IncompleteScreenState>, given: IncompleteScreenInput = input) => incompleteListOf(given, { ...noFilter, ...state });

describe('the incomplete view is offered', () => {
  it('is offered as soon as a scenario is incomplete', () => {
    expect(offersIncompleteView(incompleteness)).toEqual(true);
  });

  it('is not offered when every scenario is complete, nor without a judgement', () => {
    expect([offersIncompleteView({ ...incompleteness, scenarios: [] }), offersIncompleteView(undefined)]).toEqual([false, false]);
  });
});

describe('the title and the scope of the incomplete view', () => {
  it('counts the incomplete scenarios out of all of them', () => {
    expect(inEnglish(screenOf({}).title)).toEqual('4 incomplete scenarios out of 6');
  });

  it('tells the gaps of a dated run, the date left to the page', () => {
    expect(screenOf({}).scope).toEqual({
      key: 'incomplete.scope.run',
      endedAt: '2026-10-30T09:15:00.000Z',
    });
  });

  it('tells the gaps of a run without its date', () => {
    expect(screenOf({}, { ...input, runEndedAt: undefined }).scope).toEqual({
      key: 'incomplete.scope.runUndated',
    });
  });

  it('tells that the gaps of a run are not measured without one', () => {
    expect(
      screenOf(
        {},
        {
          ...input,
          incompleteness: { ...incompleteness, measuredWithRun: false },
        },
      ).scope,
    ).toEqual({ key: 'incomplete.scope.noRun' });
  });
});

describe('the filters of the incomplete view', () => {
  it('counts as all the incomplete scenarios those found among the scenarios', () => {
    expect(screenOf({}).all).toEqual(3);
  });

  it('offers each family some scenario has, its count, its kinds, a menu when it declares several kinds', () => {
    expect(inEnglish(screenOf({}).families)).toEqual([
      {
        family: 'testGaps',
        name: 'Gaps revealed by the run',
        count: 2,
        hasMenu: true,
        kinds: [
          { kind: 'unassertedEffect', count: 1, needsRun: true },
          { kind: 'uncalledMock', count: 1, needsRun: true },
          { kind: 'missedOutage', count: 1, needsRun: true },
        ],
      },
      {
        family: 'outOfCoverage',
        name: 'Not fully semantic',
        count: 3,
        hasMenu: true,
        kinds: [
          { kind: 'classicGiven', count: 3, needsRun: false },
          { kind: 'classicThen', count: 1, needsRun: false },
        ],
      },
    ]);
  });

  it('names the kind chosen in its family, with the count of that kind', () => {
    expect(inEnglish(screenOf({ family: 'testGaps', kind: 'uncalledMock' }).families)).toEqual([
      {
        family: 'testGaps',
        name: 'Gaps revealed by the run',
        chosenKind: 'Stub never called',
        count: 1,
        hasMenu: true,
        kinds: [
          { kind: 'unassertedEffect', count: 1, needsRun: true },
          { kind: 'uncalledMock', count: 1, needsRun: true },
          { kind: 'missedOutage', count: 1, needsRun: true },
        ],
      },
      {
        family: 'outOfCoverage',
        name: 'Not fully semantic',
        count: 3,
        hasMenu: true,
        kinds: [
          { kind: 'classicGiven', count: 3, needsRun: false },
          { kind: 'classicThen', count: 1, needsRun: false },
        ],
      },
    ]);
  });

  it('filters on the kind chosen', () => {
    expect(screenOf({ family: 'testGaps', kind: 'uncalledMock' }).filteredKinds).toEqual(['uncalledMock']);
  });

  it('filters on the kinds the family chosen declares', () => {
    expect(screenOf({ family: 'outOfCoverage' }).filteredKinds).toEqual(['undefinedStep', 'classicGiven', 'classicThen', 'noUseCase', 'severalActs']);
  });

  it('filters on nothing when nothing is chosen', () => {
    expect(screenOf({}).filteredKinds).toEqual(undefined);
  });
});

describe('the explanation of the incomplete view', () => {
  it('explains the kind chosen and offers its example', () => {
    const screen = screenOf({ family: 'testGaps', kind: 'missedOutage' });
    expect(
      inEnglish({
        explanation: screen.explanation,
        exampleKind: screen.exampleKind,
        familyKinds: screen.familyKinds,
      }),
    ).toEqual({
      explanation:
        "The scenario simulates a failure, but the When never met it. The service did not call the operation concerned, or called it only with other params than the failure's. This failure therefore does not count as tested.\n→ Check the path under test and the params of the failure, so that it falls on a call the service actually makes.",
      exampleKind: 'missedOutage',
      familyKinds: [],
    });
  });

  it('says of the scenarios without a use case that their calls cover no route, never that no use case declares it', () => {
    const screen = screenOf({ family: 'outOfCoverage', kind: 'noUseCase' });
    const explanation = inEnglish(screen.explanation) as string;

    expect(explanation).toContain('Their cases do not count in the coverage, and their calls cover no route: a route is covered only by a scenario playing the use case that declares it.');
    expect(explanation).not.toContain('attached');
  });

  it('explains an unrecognized step among what keeps a scenario from being semantic', () => {
    const screen = screenOf({ family: 'outOfCoverage', kind: 'undefinedStep' });
    expect(
      inEnglish({
        explanation: screen.explanation,
        exampleKind: screen.exampleKind,
        familyKinds: screen.familyKinds,
      }),
    ).toEqual({
      explanation:
        'No step definition recognizes the text of these steps. Cucumber does not play these scenarios, and the report measures nothing of them.\n→ Write the missing definition, or fix the text so it matches an existing definition.',
      exampleKind: 'undefinedStep',
      familyKinds: [],
    });
  });

  it('explains the family chosen and lists the kinds shown in it', () => {
    const screen = screenOf({ family: 'testGaps' });
    expect(
      inEnglish({
        explanation: screen.explanation,
        exampleKind: screen.exampleKind,
        familyKinds: screen.familyKinds,
      }),
    ).toEqual({
      explanation:
        'Scenarios where what the steps set up or check does not match what the run observed.\nTypical examples: an effect that no effect phrase checks, a stub set and never called, an outage posed and never met, or a query called without a stub.',
      familyKinds: [
        { kind: 'unassertedEffect', count: 1, needsRun: true },
        { kind: 'uncalledMock', count: 1, needsRun: true },
        { kind: 'missedOutage', count: 1, needsRun: true },
      ],
    });
  });

  it('explains all the problems when nothing is chosen', () => {
    const screen = screenOf({});
    expect(
      inEnglish({
        explanation: screen.explanation,
        exampleKind: screen.exampleKind,
        familyKinds: screen.familyKinds,
      }),
    ).toEqual({
      explanation: 'Click the badge naming the problem to see how to fix it.',
      familyKinds: [],
    });
  });
});

describe('the domains of the incomplete view', () => {
  const headers = (state: Partial<IncompleteScreenState>) =>
    screenOf(state).groups.map(({ domain, scenarios: shown, problems, densityPercent, rows }) => ({
      domain,
      scenarios: shown,
      problems,
      densityPercent,
      rows: rows.map((row) => row.key),
    }));

  it('groups the scenarios by domain, counting the problems against all the steps of the domain', () => {
    expect(headers({})).toEqual([
      {
        domain: 'order',
        scenarios: 2,
        problems: 4,
        densityPercent: 50,
        rows: ['order/place.feature:5|Places an order', 'order/read.feature:3|Reads an order'],
      },
      {
        domain: '—',
        scenarios: 1,
        problems: 2,
        densityPercent: 100,
        rows: ['ping.feature:1|Pings'],
      },
    ]);
  });

  it('counts only the problems of the family chosen', () => {
    expect(headers({ family: 'outOfCoverage', order: 'densityAsc' })).toEqual([
      {
        domain: 'order',
        scenarios: 1,
        problems: 1,
        densityPercent: 12.5,
        rows: ['order/place.feature:5|Places an order'],
      },
      {
        domain: '—',
        scenarios: 1,
        problems: 2,
        densityPercent: 100,
        rows: ['ping.feature:1|Pings'],
      },
    ]);
  });

  it('names a scenario by its label, else by its name, as written', () => {
    expect(screenOf({}).groups.flatMap((group) => group.rows.map((row) => row.name))).toEqual(['places an order', 'Reads an order', 'Pings']);
  });
});

describe('the problems of an incomplete scenario', () => {
  const placing = (state: Partial<IncompleteScreenState>) =>
    screenOf(state)
      .groups.flatMap((group) => group.rows)
      .find((row) => row.key === 'order/place.feature:5|Places an order');
  const reading = (state: Partial<IncompleteScreenState>) =>
    screenOf(state)
      .groups.flatMap((group) => group.rows)
      .find((row) => row.key === 'order/read.feature:3|Reads an order');

  it('shows a folded scenario with all its problems when a family is chosen', () => {
    expect(placing({ family: 'testGaps' })?.collapsedProblems.map((problem) => problem.kind)).toEqual(['uncalledMock', 'classicGiven', 'missedOutage']);
  });

  it('shows a folded scenario with the problems of the kind chosen only', () => {
    expect(
      placing({
        family: 'testGaps',
        kind: 'uncalledMock',
      })?.collapsedProblems.map((problem) => problem.kind),
    ).toEqual(['uncalledMock']);
  });

  it('dims the problems out of the filter', () => {
    expect(placing({ family: 'testGaps' })?.problems.map((problem) => [problem.kind, problem.dimmed])).toEqual([
      ['uncalledMock', false],
      ['classicGiven', true],
      ['missedOutage', false],
    ]);
  });

  it('tells a stub never called and an outage never met by the step that posed them', () => {
    expect(inEnglish(placing({})?.problems.map((problem) => problem.text))).toEqual([
      'accounts GET /profile, posed by “the customer lives in France”',
      'a cart holds a book',
      'catalog, made unavailable by “the catalog is down”',
    ]);
  });

  it('tells a problem without step by its detail', () => {
    expect(inEnglish(reading({})?.problems.map((problem) => problem.text))).toEqual(['mailbox']);
  });

  it('offers a peek on a problem at the line of a step only', () => {
    const lines = {
      ...input,
      incompleteness: {
        ...incompleteness,
        scenarios: [
          {
            key: 'ping.feature:1|Pings',
            problems: [
              { kind: 'classicGiven' as const, line: 2, text: 'a ping' },
              { kind: 'classicThen' as const, line: 9, text: 'the tag' },
            ],
          },
        ],
      },
    };
    expect(screenOf({}, lines).groups[0]?.rows[0]?.problems.map((problem) => [problem.line, problem.peekable])).toEqual([
      [2, true],
      [9, false],
    ]);
  });

  it('carries the samples of the effects no Then checks, on the system of the problem', () => {
    expect(reading({})?.problems.map((problem) => problem.payloads)).toEqual([[{ system: 'mailbox', samples: [{ to: 'ada@example.com' }] }]]);
  });

  it('carries no sample without a run', () => {
    expect(screenOf({}, { ...input, runs: undefined }).groups.flatMap((group) => group.rows.flatMap((row) => row.problems.map((problem) => problem.payloads.length)))).toEqual([
      0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe('the peek of a step', () => {
  it('peeks from two steps before to two steps after the line of the problem', () => {
    expect(peekOf(scenarios[0] as IncompleteSourceScenario, 7)).toEqual([
      {
        line: 2,
        keyword: 'Given',
        text: 'the customer lives in France',
        current: false,
      },
      {
        line: 6,
        keyword: 'Given',
        text: 'a cart holds a book',
        current: false,
      },
      { line: 7, keyword: 'And', text: 'the catalog is down', current: true },
      {
        line: 8,
        keyword: 'When',
        text: 'the customer places an order',
        current: false,
      },
      {
        line: 9,
        keyword: 'Then',
        text: 'the order is refused',
        current: false,
      },
    ]);
  });

  it('peeks at nothing on a line no step has', () => {
    expect(peekOf(scenarios[0] as IncompleteSourceScenario, 5)).toEqual([]);
  });
});

describe('the address of the incomplete view', () => {
  it('writes the kind chosen, else the family', () => {
    expect([
      incompleteAddressOf({ family: 'testGaps', kind: 'uncalledMock' }),
      incompleteAddressOf({ family: 'testGaps', kind: '' }),
      incompleteAddressOf({ family: '', kind: '' }),
    ]).toEqual(['uncalledMock', 'testGaps', '']);
  });

  it('reads a family, a kind with its family, or nothing', () => {
    expect([incompleteFilterOfAddress('testGaps'), incompleteFilterOfAddress('classicThen'), incompleteFilterOfAddress('')]).toEqual([
      { family: 'testGaps', kind: '' },
      { family: 'outOfCoverage', kind: 'classicThen' },
      { family: '', kind: '' },
    ]);
  });
});

const PLACE = 'order/place.feature:5|Places an order';
const READ = 'order/read.feature:3|Reads an order';
const pageOf = (state: Partial<IncompletePageState>) => incompleteScreenOf(input, { ...noFilter, expanded: [], folded: [], ...state }, { readableLabel }, 'en');

describe('the screen of the incomplete view', () => {
  it('says the whole view as nothing is chosen and every scenario is folded', () => {
    expect(pageOf({})).toEqual({
  title: { key: 'incomplete.title', params: { count: 4, total: 6 } },
  scope: { key: 'incomplete.scope.run', endedAt: '2026-10-30T09:15:00.000Z' },
  filters: [
    { family: '', label: { key: 'incomplete.all' }, count: 3, pressed: true, menu: null },
    {
      family: 'testGaps',
      label: { key: 'incomplete.family.testGaps' },
      count: 2,
      pressed: false,
      menu: [
        { kind: 'unassertedEffect', label: { key: 'incomplete.kind.unassertedEffect' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: false },
        { kind: 'uncalledMock', label: { key: 'incomplete.kind.uncalledMock' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: false },
        { kind: 'missedOutage', label: { key: 'incomplete.kind.missedOutage' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: false },
      ],
    },
    {
      family: 'outOfCoverage',
      label: { key: 'incomplete.family.outOfCoverage' },
      count: 3,
      pressed: false,
      menu: [
        { kind: 'classicGiven', label: { key: 'incomplete.kind.classicGiven' }, count: 3, needsRun: null, pressed: false },
        { kind: 'classicThen', label: { key: 'incomplete.kind.classicThen' }, count: 1, needsRun: null, pressed: false },
      ],
    },
  ],
  orders: [
    { value: 'problemsDesc', label: { key: 'incomplete.order.problemsDesc' } },
    { value: 'problemsAsc', label: { key: 'incomplete.order.problemsAsc' } },
    { value: 'densityDesc', label: { key: 'incomplete.order.densityDesc' } },
    { value: 'densityAsc', label: { key: 'incomplete.order.densityAsc' } },
  ],
  explanation: { key: 'incomplete.explain.all' },
  example: { label: { key: 'incomplete.example.show' }, kind: null },
  familyKinds: [],
  groups: [
    {
      domain: 'order',
      title: 'Order',
      stats: { list: [
          { key: 'incomplete.group.scenarios', params: { count: 2 } },
          { key: 'incomplete.group.problems', params: { count: 4 } },
          { key: 'incomplete.group.density', params: { percent: '50' } },
        ], as: 'dots' },
      folded: false,
      expandAll: { key: 'incomplete.expandAll' },
      rows: [
        {
          key: 'order/place.feature:5|Places an order',
          name: 'Places an order',
          where: 'features/order/place.feature:5',
          open: false,
          toggle: { key: 'incomplete.expand' },
          box: { key: 'incomplete.openBox' },
          problems: [
            {
              kind: 'uncalledMock',
              label: { key: 'incomplete.kind.uncalledMock' },
              dimmed: false,
              line: ':2',
              peekable: true,
              text: { key: 'incomplete.posedBy', params: { detail: 'accounts GET /profile', step: 'the customer lives in France' } },
              payloads: [],
            },
            {
              kind: 'classicGiven',
              label: { key: 'incomplete.kind.classicGiven' },
              dimmed: false,
              line: ':6',
              peekable: true,
              text: 'a cart holds a book',
              payloads: [],
            },
            {
              kind: 'missedOutage',
              label: { key: 'incomplete.kind.missedOutage' },
              dimmed: false,
              line: ':7',
              peekable: true,
              text: { key: 'incomplete.downBy', params: { detail: 'catalog', step: 'the catalog is down' } },
              payloads: [],
            },
          ],
          gherkin: null,
        },
        {
          key: 'order/read.feature:3|Reads an order',
          name: 'Reads an order',
          where: 'features/order/read.feature:3',
          open: false,
          toggle: { key: 'incomplete.expand' },
          box: { key: 'incomplete.openBox' },
          problems: [
            {
              kind: 'unassertedEffect',
              label: { key: 'incomplete.kind.unassertedEffect' },
              dimmed: false,
              line: ':4',
              peekable: true,
              text: 'mailbox',
              payloads: [{ system: 'mailbox', samples: [{ to: 'ada@example.com' }] }],
            },
          ],
          gherkin: null,
        },
      ],
    },
    {
      domain: '—',
      title: { key: 'events.noDomain' },
      stats: { list: [
          { key: 'incomplete.group.scenarios', params: { count: 1 } },
          { key: 'incomplete.group.problems', params: { count: 2 } },
          { key: 'incomplete.group.density', params: { percent: '100' } },
        ], as: 'dots' },
      folded: false,
      expandAll: { key: 'incomplete.expandAll' },
      rows: [
        {
          key: 'ping.feature:1|Pings',
          name: 'Pings',
          where: 'features/ping.feature:1',
          open: false,
          toggle: { key: 'incomplete.expand' },
          box: { key: 'incomplete.openBox' },
          problems: [
            {
              kind: 'classicGiven',
              label: { key: 'incomplete.kind.classicGiven' },
              dimmed: false,
              line: ':2',
              peekable: true,
              text: 'a ping',
              payloads: [],
            },
            {
              kind: 'classicThen',
              label: { key: 'incomplete.kind.classicThen' },
              dimmed: false,
              line: ':3',
              peekable: true,
              text: 'the answer is pong',
              payloads: [],
            },
          ],
          gherkin: null,
        },
      ],
    },
  ],
});
  });

  it('puts on the title of an unfolded scenario a problem no step of its Gherkin carries', () => {
    const onItsTitle: IncompleteScreenInput = {
      ...input,
      incompleteness: {
        ...incompleteness,
        scenarios: incompleteness.scenarios.map((scenario) =>
          scenario.key === READ ? { ...scenario, problems: [...scenario.problems, { kind: 'uncalledMock' as const, line: 3, detail: 'accounts GET /profile' }] } : scenario,
        ),
      },
    };
    const read = incompleteScreenOf(onItsTitle, { ...noFilter, expanded: [READ], folded: [] }, { readableLabel }, 'en')
      .groups.flatMap((group) => group.rows)
      .find((row) => row.key === READ)!;

    expect(read.gherkin!.onTitle).toEqual([{ kind: 'uncalledMock', label: { key: 'incomplete.kind.uncalledMock' }, detail: 'accounts GET /profile', dimmed: false }]);
    expect(read.gherkin!.steps.map((step) => step.chips.length)).toEqual([1, 0]);
  });

  it('says the Gherkin of the scenarios unfolded and a domain folded', () => {
    expect(pageOf({ expanded: [PLACE, READ], folded: ['—'] }).groups).toEqual([
  {
    domain: 'order',
    title: 'Order',
    stats: { list: [
        { key: 'incomplete.group.scenarios', params: { count: 2 } },
        { key: 'incomplete.group.problems', params: { count: 4 } },
        { key: 'incomplete.group.density', params: { percent: '50' } },
      ], as: 'dots' },
    folded: false,
    expandAll: { key: 'incomplete.collapseAll' },
    rows: [
      {
        key: 'order/place.feature:5|Places an order',
        name: 'Places an order',
        where: 'features/order/place.feature:5',
        open: true,
        toggle: { key: 'incomplete.collapse' },
        box: { key: 'incomplete.openBox' },
        problems: null,
        gherkin: {
          steps: [
            {
              line: ':2',
              keyword: 'Given',
              text: 'the customer lives in France',
              background: true,
              faulty: true,
              chips: [{ kind: 'uncalledMock', label: { key: 'incomplete.kind.uncalledMock' }, detail: 'accounts GET /profile', dimmed: false }],
            },
            {
              line: ':6',
              keyword: 'Given',
              text: 'a cart holds a book',
              background: false,
              faulty: true,
              chips: [{ kind: 'classicGiven', label: { key: 'incomplete.kind.classicGiven' }, dimmed: false }],
            },
            {
              line: ':7',
              keyword: 'And',
              text: 'the catalog is down',
              background: false,
              faulty: true,
              chips: [{ kind: 'missedOutage', label: { key: 'incomplete.kind.missedOutage' }, detail: 'catalog', dimmed: false }],
            },
            { line: ':8', keyword: 'When', text: 'the customer places an order', background: false, faulty: false, chips: [] },
            { line: ':9', keyword: 'Then', text: 'the order is refused', background: false, faulty: false, chips: [] },
          ],
          onTitle: [],
        },
      },
      {
        key: 'order/read.feature:3|Reads an order',
        name: 'Reads an order',
        where: 'features/order/read.feature:3',
        open: true,
        toggle: { key: 'incomplete.collapse' },
        box: { key: 'incomplete.openBox' },
        problems: null,
        gherkin: {
          steps: [
            {
              line: ':4',
              keyword: 'When',
              text: 'the customer reads an order',
              background: false,
              faulty: true,
              chips: [{ kind: 'unassertedEffect', label: { key: 'incomplete.kind.unassertedEffect' }, detail: 'mailbox', dimmed: false }],
            },
            { line: ':5', keyword: 'Then', text: 'the order is shown', background: false, faulty: false, chips: [] },
          ],
          onTitle: [],
        },
      },
    ],
  },
  {
    domain: '—',
    title: { key: 'events.noDomain' },
    stats: { list: [
        { key: 'incomplete.group.scenarios', params: { count: 1 } },
        { key: 'incomplete.group.problems', params: { count: 2 } },
        { key: 'incomplete.group.density', params: { percent: '100' } },
      ], as: 'dots' },
    folded: true,
    expandAll: { key: 'incomplete.expandAll' },
    rows: [
      {
        key: 'ping.feature:1|Pings',
        name: 'Pings',
        where: 'features/ping.feature:1',
        open: false,
        toggle: { key: 'incomplete.expand' },
        box: { key: 'incomplete.openBox' },
        problems: [
          { kind: 'classicGiven', label: { key: 'incomplete.kind.classicGiven' }, dimmed: false, line: ':2', peekable: true, text: 'a ping', payloads: [] },
          { kind: 'classicThen', label: { key: 'incomplete.kind.classicThen' }, dimmed: false, line: ':3', peekable: true, text: 'the answer is pong', payloads: [] },
        ],
        gherkin: null,
      },
    ],
  },
]);
  });

  it('says a kind chosen in its family: the filters, the explanation, the example and the domains', () => {
    const screen = pageOf({ family: 'testGaps', kind: 'uncalledMock' });
    expect({ filters: screen.filters, explanation: screen.explanation, example: screen.example, familyKinds: screen.familyKinds, groups: screen.groups }).toEqual({
  filters: [
    { family: '', label: { key: 'incomplete.all' }, count: 3, pressed: false, menu: null },
    {
      family: 'testGaps',
      label: { key: 'incomplete.filter.chosen', params: { family: { key: 'incomplete.family.testGaps' }, kind: { key: 'incomplete.kind.uncalledMock' } } },
      count: 1,
      pressed: true,
      menu: [
        { kind: 'unassertedEffect', label: { key: 'incomplete.kind.unassertedEffect' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: false },
        { kind: 'uncalledMock', label: { key: 'incomplete.kind.uncalledMock' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: true },
        { kind: 'missedOutage', label: { key: 'incomplete.kind.missedOutage' }, count: 1, needsRun: { key: 'incomplete.needsRun' }, pressed: false },
      ],
    },
    {
      family: 'outOfCoverage',
      label: { key: 'incomplete.family.outOfCoverage' },
      count: 3,
      pressed: false,
      menu: [
        { kind: 'classicGiven', label: { key: 'incomplete.kind.classicGiven' }, count: 3, needsRun: null, pressed: false },
        { kind: 'classicThen', label: { key: 'incomplete.kind.classicThen' }, count: 1, needsRun: null, pressed: false },
      ],
    },
  ],
  explanation: { key: 'incomplete.explain.uncalledMock' },
  example: { label: { key: 'incomplete.example.show' }, kind: 'uncalledMock' },
  familyKinds: [],
  groups: [
    {
      domain: 'order',
      title: 'Order',
      stats: { list: [
          { key: 'incomplete.group.scenarios', params: { count: 1 } },
          { key: 'incomplete.group.problems', params: { count: 1 } },
          { key: 'incomplete.group.density', params: { percent: '12.5' } },
        ], as: 'dots' },
      folded: false,
      expandAll: { key: 'incomplete.expandAll' },
      rows: [
        {
          key: 'order/place.feature:5|Places an order',
          name: 'Places an order',
          where: 'features/order/place.feature:5',
          open: false,
          toggle: { key: 'incomplete.expand' },
          box: { key: 'incomplete.openBox' },
          problems: [
            {
              kind: 'uncalledMock',
              label: { key: 'incomplete.kind.uncalledMock' },
              dimmed: false,
              line: ':2',
              peekable: true,
              text: { key: 'incomplete.posedBy', params: { detail: 'accounts GET /profile', step: 'the customer lives in France' } },
              payloads: [],
            },
          ],
          gherkin: null,
        },
      ],
    },
  ],
});
  });

  it('says a family chosen without a kind: its kinds listed, no example', () => {
    const screen = pageOf({ family: 'outOfCoverage' });
    expect({ explanation: screen.explanation, example: screen.example, familyKinds: screen.familyKinds, stats: screen.groups.map((group) => group.stats) }).toEqual({
  explanation: { key: 'incomplete.familyExplain.outOfCoverage' },
  example: { label: { key: 'incomplete.example.show' }, kind: null },
  familyKinds: [
    { kind: 'classicGiven', label: { key: 'incomplete.kind.classicGiven' }, count: 3, example: { key: 'incomplete.example.show' } },
    { kind: 'classicThen', label: { key: 'incomplete.kind.classicThen' }, count: 1, example: { key: 'incomplete.example.show' } },
  ],
  stats: [
    { list: [
        { key: 'incomplete.group.scenarios', params: { count: 1 } },
        { key: 'incomplete.group.problems', params: { count: 1 } },
        { key: 'incomplete.group.density', params: { percent: '12.5' } },
      ], as: 'dots' },
    { list: [
        { key: 'incomplete.group.scenarios', params: { count: 1 } },
        { key: 'incomplete.group.problems', params: { count: 2 } },
        { key: 'incomplete.group.density', params: { percent: '100' } },
      ], as: 'dots' },
  ],
});
  });
});

describe('the examples and the title of the Box dialog', () => {
  it('says the example of a kind, with or without its filter, and the rule of the domains', () => {
    expect([incompleteExampleOf('uncalledMock', true), incompleteExampleOf('classicThen', false), domainRuleExampleOf()]).toEqual([
  {
    title: { key: 'incomplete.kind.uncalledMock' },
    explain: { key: 'incomplete.explain.uncalledMock' },
    bad: { tag: { key: 'incomplete.example.bad' }, code: { key: 'incomplete.example.uncalledMock.bad' } },
    ok: { tag: { key: 'incomplete.example.ok' }, code: { key: 'incomplete.example.uncalledMock.ok' } },
    filter: true,
  },
  {
    title: { key: 'incomplete.kind.classicThen' },
    explain: { key: 'incomplete.explain.classicThen' },
    bad: { tag: { key: 'incomplete.example.bad' }, code: { key: 'incomplete.example.classicThen.bad' } },
    ok: { tag: { key: 'incomplete.example.ok' }, code: { key: 'incomplete.example.classicThen.ok' } },
    filter: false,
  },
  {
    title: { key: 'home.domainRule.title' },
    explain: { key: 'home.domainRule.explain' },
    bad: { tag: { key: 'incomplete.example.bad' }, code: { key: 'home.domainRule.bad' } },
    ok: { tag: { key: 'incomplete.example.ok' }, code: { key: 'home.domainRule.ok' } },
    filter: false,
  },
]);
  });

  it('titles the Box of a scenario by its label, else its name, capitalized, with its place', () => {
    expect([
      incompleteBoxTitleOf({ label: 'places an order', scenario: 'Places an order', feature: 'features/order/place.feature', line: 5 }),
      incompleteBoxTitleOf({ scenario: 'reads an order', feature: 'features/order/read.feature', line: 3 }),
      incompleteBoxTitleOf({ feature: 'features/ping.feature', line: 1 }),
    ]).toEqual([
  { name: 'Places an order', where: 'features/order/place.feature:5' },
  { name: 'Reads an order', where: 'features/order/read.feature:3' },
  { name: '', where: 'features/ping.feature:1' },
]);
  });
});

describe('the example of a query called without a mock', () => {
  it('is named, explained and shown wrong then right by the texts of its kind', () => {
    expect(incompleteExampleOf('unmockedQuery', true)).toEqual({
      title: { key: 'incomplete.kind.unmockedQuery' },
      explain: { key: 'incomplete.explain.unmockedQuery' },
      bad: { tag: { key: 'incomplete.example.bad' }, code: { key: 'incomplete.example.unmockedQuery.bad' } },
      ok: { tag: { key: 'incomplete.example.ok' }, code: { key: 'incomplete.example.unmockedQuery.ok' } },
      filter: true,
    });
  });
});
