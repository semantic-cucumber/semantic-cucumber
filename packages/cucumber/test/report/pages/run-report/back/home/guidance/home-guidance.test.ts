import { describe, expect, it } from 'vitest';
import type { Execution } from '../../../../../../../src/model/facts/run/execution';
import { homeBlindOf, homeTracksOf, type HomeTracksFacts } from '../../../../../../../src/report/pages/run-report/back/home/guidance/home-guidance';
import type { HttpCoverage } from '../../../../../../../src/model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import type { SourcesReading } from '../../../../../../../src/report/pages/run-report/back/home/guidance/missing-sources';
import type { CoverageScore } from '../../../../../../../src/model/judgements/project/synthesis';
import type { UseCaseHoles } from '../../../../../../../src/report/pages/run-report/back/explorer/holes/use-case-holes';
import type { WayCoverage } from '../../../../../../../src/model/judgements/project/coverage/way-coverage';
import { inEnglish } from '../in-english';

const sources = (over: Partial<SourcesReading> = {}): SourcesReading => ({
  actions: [{ constant: 'readOrder' }],
  http: {},
  domainCoverage: { perDomain: [{}], unclaimedTags: [] },
  execution: {},
  actorKinds: { customer: 'human', visitor: 'anonymous' },
  featureDomains: { flat: false },
  systems: [{}],
  stateSystems: [],
  apis: [{}],
  ...over,
});

describe('what the report cannot see (home.blind)', () => {
  it('shows nothing when no source is missing', () => {
    expect(inEnglish(homeBlindOf(sources()))).toEqual(null);
  });

  it('counts a single missing source in the singular, with what it hides and how to give it', () => {
    expect(inEnglish(homeBlindOf(sources({ systems: [] })))).toEqual({
      head: '1 source is missing from this report.',
      shown: [
        {
          source: 'systems',
          what: 'No system declared',
          effect: 'Cannot show what the use cases write in your data.',
          fix: '<code>semantic-cucumber generate table</code>',
        },
      ],
      folded: [],
      more: null,
    });
  });

  it('shows the three gravest missing sources and folds the others', () => {
    const blind = homeBlindOf(
      sources({
        systems: [],
        apis: [],
        execution: null,
        http: null,
        domainCoverage: null,
        actorKinds: {},
      }),
    );

    expect(
      inEnglish({
        head: blind?.head,
        shown: blind?.shown.map((each) => each.source),
        folded: blind?.folded.map((each) => each.source),
        more: blind?.more,
      }),
    ).toEqual({
      head: '5 sources are missing from this report.',
      shown: ['routeInventory', 'run', 'actors'],
      folded: ['systems', 'externalApis'],
      more: 'See the full list (2 more)',
    });
  });
});

const score = (over: Partial<CoverageScore> = {}): CoverageScore => ({
  coveredCases: 12,
  totalCases: 20,
  percent: 60,
  actions: 4,
  events: 0,
  complete: 1,
  actionCases: { covered: 12, total: 20 },
  eventCases: { covered: 0, total: 0 },
  writtenCases: 14,
  notPlayedCases: 2,
  notPlayedThroughWayCases: 0,
  failedCases: 0,
  ...over,
});

const route = (path: string) => ({ method: 'GET', path });

const http = (over: Partial<HttpCoverage> = {}): HttpCoverage => ({
  total: 10,
  covered: 7,
  percent: 70,
  excluded: 0,
  untested: [route('/a'), route('/b'), route('/c')],
  routes: [],
  orphans: [],
  actionsWithoutRoute: 0,
  calls: { called: [route('/a')], neverCalled: [route('/b'), route('/c')] },
  ...over,
});

const run = (over: Partial<Execution> = {}): Execution =>
  ({
    summary: {
      passed: 1,
      failed: 0,
      pending: 0,
      skipped: 0,
      other: 0,
      total: 1,
      variants: 0,
      durationMs: 1,
    },
    byScenario: {},
    ...over,
  }) as Execution;

const nothingToDo = (over: Partial<HomeTracksFacts> = {}): HomeTracksFacts => ({
  synthesis: {
    score: score({
      coveredCases: 20,
      writtenCases: 20,
      totalCases: 20,
      notPlayedCases: 0,
    }),
    onlyNominal: 0,
  },
  http: http({ untested: [], calls: { called: [], neverCalled: [] } }),
  incompleteness: {
    measuredWithRun: true,
    total: 8,
    complete: 8,
    semantic: 8,
    counts: {},
    scenarios: [],
  } as unknown as Incompleteness,
  execution: run(),
  ways: [],
  ...over,
});

const ways: WayCoverage[] = [
  {
    step: 'the customer opens the order',
    ways: [
      {
        way: 'by the menu',
        isDefault: true,
        runs: [{ scenario: 'Open', scenarioKey: 'k1', key: 'k1', status: 'passed' }],
      },
      {
        way: 'by the tab',
        isDefault: false,
        runs: [
          {
            scenario: 'Open',
            scenarioKey: 'k1',
            key: 'k1 · via by the tab',
            status: 'failed',
          },
        ],
      },
      { way: 'by the link', isDefault: false, runs: [] },
      { way: 'by the search', isDefault: false, runs: [] },
    ],
  },
];

const hole = (action: string, gaps: number): UseCaseHoles => ({
  action,
  gaps: Array.from({ length: gaps }, () => ({}) as UseCaseHoles['gaps'][number]),
});

const tracks = (facts: HomeTracksFacts, holes: readonly UseCaseHoles[] = []) =>
  inEnglish(homeTracksOf(facts, holes)) as {
    count: unknown;
    none: unknown;
    shown: { kind: string }[];
    folded: { kind: string }[];
    more: unknown;
  };
const card = (kind: string, facts: HomeTracksFacts, holes: readonly UseCaseHoles[] = []) => {
  const all = tracks(facts, holes);
  return [...all.shown, ...all.folded].find((each) => each.kind === kind);
};

const PLAYED = { byScenario: { 'orders.feature:3': { status: 'passed' } } } as unknown as Execution;

describe('the ways forward (home.tracks)', () => {
  it('says nothing is urgent when no way forward is left', () => {
    expect(tracks(nothingToDo({ execution: PLAYED }))).toEqual({
      count: null,
      none: { text: '✓ Nothing urgent: breadth, assertions and edge cases are green.', measured: true },
      shown: [],
      folded: [],
      more: null,
    });
  });

  it('says without a run that the test gaps were not looked for, rather than that there are none', () => {
    expect(tracks(nothingToDo({ execution: { byScenario: {} } as unknown as Execution })).none).toMatchObject({ measured: false });
    expect(tracks(nothingToDo({ execution: null })).none).toEqual({
      text: 'No run found. This report relies on the analysis of your scenarios alone, which reports nothing urgent. Run your suite with <code>semantic-cucumber run</code> to find any test gaps.',
      measured: false,
    });
  });

  it('counts the ways forward, shows three in their fixed order, defects first, and folds the others', () => {
    const facts = nothingToDo({
      synthesis: { score: score(), onlyNominal: 2 },
      http: http(),
      ways,
      execution: run({
        matrix: {
          stacks: ['mysql', 'postgres'],
          scenarios: {},
          divergent: ['a.feature:3|Sell'],
          played: { mysql: 1, postgres: 1 },
          filters: {},
        },
      }),
    });
    const all = tracks(facts, [hole('Read an order', 1)]);

    expect({
      count: all.count,
      shown: all.shown.map((each) => each.kind),
      folded: all.folded.map((each) => each.kind),
      more: all.more,
    }).toEqual({
      count: '7',
      shown: ['broken', 'divergent', 'cases'],
      folded: ['holes', 'routes', 'shallow', 'unplayed'],
      more: 'and 4 other ways forward',
    });
  });
});

describe('a way forward (home.track.<kind>)', () => {
  it('repairs the other ways of doing that did not pass, a defect', () => {
    expect(card('broken', nothingToDo({ ways }))).toEqual({
      kind: 'broken',
      n: 1,
      defect: true,
      verb: 'Repair the ways of doing',
      unit: 'way of doing',
      sentence: 'failing: this path does not reach the same result',
      note: null,
      sheet: 'broken',
      others: [],
    });
  });

  it('plays the other ways of doing no run played', () => {
    expect(card('unplayed', nothingToDo({ ways }))).toEqual({
      kind: 'unplayed',
      n: 2,
      defect: false,
      verb: 'Play the ways of doing',
      unit: 'ways of doing',
      sentence: 'never played',
      note: null,
      sheet: 'unplayed',
      others: [],
    });
  });

  it('tells no way of doing unplayed without a run', () => {
    expect(card('unplayed', nothingToDo({ ways, execution: null }))).toEqual(undefined);
  });

  it('repairs the migration where marked scenarios fail on the new stack, and marks those already passing', () => {
    const migration = {
      tags: '@migrated',
      marked: 3,
      total: 9,
      regressions: ['a.feature:3|Sell'],
      ready: ['a.feature:9|Ship', 'a.feature:12|Pay'],
      pending: [],
    };
    const facts = nothingToDo({ execution: run({ migration }) });

    expect({
      broken: card('migrationBroken', facts),
      ready: card('migrationReady', facts),
    }).toEqual({
      broken: {
        kind: 'migrationBroken',
        n: 1,
        defect: true,
        verb: 'Repair the migration',
        unit: 'scenario',
        sentence: 'marked migrated and failing on the new stack',
        note: null,
        sheet: 'migrationBroken',
        others: [],
      },
      ready: {
        kind: 'migrationReady',
        n: 2,
        defect: false,
        verb: 'Mark as migrated',
        unit: 'scenarios',
        sentence: 'already pass on the new stack without being marked',
        note: null,
        sheet: 'migrationReady',
        others: [],
      },
    });
  });

  it('explains the scenarios that diverge between stacks, a defect', () => {
    const matrix = {
      stacks: ['mysql', 'postgres'],
      scenarios: {},
      divergent: ['a.feature:3|Sell', 'a.feature:9|Ship'],
      played: { mysql: 2, postgres: 2 },
      filters: {},
    };

    expect(card('divergent', nothingToDo({ execution: run({ matrix }) }))).toEqual({
      kind: 'divergent',
      n: 2,
      defect: true,
      verb: 'Explain the divergences',
      unit: 'scenarios',
      sentence: 'green on one stack and red on another',
      note: null,
      sheet: 'divergent',
      others: [],
    });
  });

  it('covers the expected cases no scenario writes, not those written and unproven', () => {
    expect(
      card(
        'cases',
        nothingToDo({
          synthesis: {
            score: score({
              totalCases: 20,
              writtenCases: 14,
              coveredCases: 12,
            }),
            onlyNominal: 0,
          },
        }),
      ),
    ).toEqual({
      kind: 'cases',
      n: 6,
      defect: false,
      verb: 'Cover the expected cases',
      unit: 'expected cases',
      sentence: 'without a scenario',
      note: null,
      sheet: 'cases',
      others: [],
    });
  });

  it('counts the cases left of a model frozen before the written cases were kept, from those covered', () => {
    const { writtenCases: _written, ...before } = score({
      totalCases: 20,
      coveredCases: 12,
    });

    expect(
      card(
        'cases',
        nothingToDo({
          synthesis: { score: before as CoverageScore, onlyNominal: 0 },
        }),
      ),
    ).toEqual({
      kind: 'cases',
      n: 8,
      defect: false,
      verb: 'Cover the expected cases',
      unit: 'expected cases',
      sentence: 'without a scenario',
      note: null,
      sheet: 'cases',
      others: [],
    });
  });

  it('fills the holes, every effect left unchecked by each use case summed', () => {
    expect(card('holes', nothingToDo(), [hole('Read an order', 2), hole('Cancel an order', 1)])).toEqual({
      kind: 'holes',
      n: 3,
      defect: false,
      verb: 'Fill the holes',
      unit: 'effects',
      sentence: 'that no scenario of their use case checks',
      note: null,
      sheet: 'holes',
      others: [],
    });
  });

  it('fills first the gravest reason, the others at its foot, and opens the sheet of that reason', () => {
    const incompleteness = { total: 5, semantic: 5, scenarios: [], counts: { uncalledMock: 2, missedOutage: 1, unmockedQuery: 1 } } as unknown as Incompleteness;

    expect(card('holes', nothingToDo({ incompleteness }))).toEqual({
      kind: 'holes',
      n: 1,
      defect: false,
      verb: 'Fill the holes',
      unit: 'scenario',
      sentence: 'calls a query no stub answers',
      note: null,
      sheet: 'unmockedQuery',
      others: ['1 scenario with an outage never met', '2 scenarios with a stub never called'],
    });
  });

  it('attaches the routes no use case attaches, without a note when the run saw the calls', () => {
    expect(card('routes', nothingToDo({ http: http() }))).toEqual({
      kind: 'routes',
      n: 3,
      defect: false,
      verb: 'Attach the missing routes',
      unit: 'routes',
      sentence: 'not attached to a use case',
      note: null,
      sheet: 'routes',
      others: [],
    });
  });

  it('notes, without a run, that one would tell which routes the tests call', () => {
    const { calls: _calls, ...unmeasured } = http();

    expect(card('routes', nothingToDo({ http: unmeasured as HttpCoverage, execution: null }))).toEqual({
      kind: 'routes',
      n: 3,
      defect: false,
      verb: 'Attach the missing routes',
      unit: 'routes',
      sentence: 'not attached to a use case',
      note: 'Run the tests: the routes your tests already call will be marked “called”, and they are the first to declare in a use case.',
      sheet: 'routes',
      others: [],
    });
  });

  it('notes, with a run that saw no call, how to let it see them', () => {
    const { calls: _calls, ...unmeasured } = http();

    expect(card('routes', nothingToDo({ http: unmeasured as HttpCoverage }))).toEqual({
      kind: 'routes',
      n: 3,
      defect: false,
      verb: 'Attach the missing routes',
      unit: 'routes',
      sentence: 'not attached to a use case',
      note: 'The library saw no call to the application during the run. Declare its address in back({ baseUrl }), next to your send if you have one, so that it measures which of these routes your tests call.',
      sheet: 'routes',
      others: [],
    });
  });

  it('has no way forward on the routes without an inventory', () => {
    expect(card('routes', nothingToDo({ http: null }))).toEqual(undefined);
  });

  it('completes the scenarios not yet semantic, over all of them', () => {
    const incompleteness = {
      measuredWithRun: true,
      total: 8,
      complete: 5,
      semantic: 5,
      counts: {},
      scenarios: [],
    } as unknown as Incompleteness;

    expect(card('incomplete', nothingToDo({ incompleteness }))).toEqual({
      kind: 'incomplete',
      n: 3,
      defect: false,
      verb: 'Complete the scenarios',
      unit: 'scenarios',
      sentence: 'out of 8 have a classic step, an unrecognised step, a When without a use case, or several Whens',
      note: null,
      sheet: 'incomplete',
      others: [],
    });
  });

  it('deepens the use cases that test only their nominal case', () => {
    expect(
      card(
        'shallow',
        nothingToDo({
          synthesis: {
            score: score({
              coveredCases: 20,
              writtenCases: 20,
              totalCases: 20,
            }),
            onlyNominal: 1,
          },
        }),
      ),
    ).toEqual({
      kind: 'shallow',
      n: 1,
      defect: false,
      verb: 'Deepen the edge cases',
      unit: 'use case',
      sentence: 'tests only the nominal case',
      note: null,
      sheet: 'shallow',
      others: [],
    });
  });
});
