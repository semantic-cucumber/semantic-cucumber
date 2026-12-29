import { describe, expect, it } from 'vitest';
import type { Execution } from '../../../../../src/model/facts/run/execution';
import { holeEffectKeyOf, holeScenariosOf, useCaseHolesOf, type HoleRunReading, type UseCaseHoles } from '../../../../../src/model/judgements/project/migration/use-case-holes';

const effect = (system: string, extra: Record<string, unknown> = {}) => ({ system, change: 'created', samples: [], ...extra });

describe('the identity of an effect', () => {
  it('names an operation apart from the other operations of its API, by its real name rather than the label shown', () => {
    expect([
      holeEffectKeyOf({ system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock' }),
      holeEffectKeyOf({ system: 'inventory:reservations → releaseStock', systemName: 'inventory:reservations:releaseStock' }),
    ]).toEqual(['inventory:reservations:reserveStock', 'inventory:reservations:releaseStock']);
  });

  it('names a table whatever change it underwent, a change only at the end of the name', () => {
    expect([
      holeEffectKeyOf({ system: 'db:shipping.shipment / db:shipping.shipment.created', systemName: 'db:shipping.shipment.created' }),
      holeEffectKeyOf({ system: 'db:stock.item.updated' }),
      holeEffectKeyOf({ system: 'db:stock.removed.item' }),
    ]).toEqual(['db:shipping.shipment', 'db:stock.item', 'db:stock.removed.item']);
  });
});

describe('the holes of a use case that calls two operations of one API', () => {
  const replacing = (key: string, gherkin: readonly unknown[] = []) => ({ key, feature: 'test/features/notices/a.feature', scenario: key, actions: ['Replace a notice'], outcomes: ['201'], gherkin });
  const operation = (name: string) => effect(`catalog:tokens → ${name}`, { systemName: `catalog:tokens:${name}`, systemKey: 'catalog:tokens' });
  const holesOf = (scenarios: readonly unknown[], byScenario: Record<string, unknown>) =>
    useCaseHolesOf(scenarios as never, { byScenario } as unknown as Execution).map((holes) => holes.gaps.map(holeEffectKeyOf));

  it('shows a hole on the operation no scenario checks, though another operation of the same API is checked', () => {
    const run = { status: 'passed', durationMs: 1, observedEffects: [operation('postNotice')], silentEffects: [operation('withdrawNotice')] };

    expect(holesOf([replacing('replaces')], { replaces: run })).toEqual([['catalog:tokens:withdrawNotice']]);
  });

  it('reads a check of the whole API, by a scenario that could not play it, as a check of each of its operations', () => {
    const checkingTheApi = { text: 'the catalog is called', role: 'outcome', semantic: true, systems: [{ key: 'catalog:tokens', family: 'external', reading: 'change' }] };
    const byScenario = {
      replaces: { status: 'passed', durationMs: 1, observedEffects: [], silentEffects: [operation('withdrawNotice')] },
      'replaces and checks': { status: 'skipped', durationMs: 0, notStarted: true },
    };

    expect(holesOf([replacing('replaces'), replacing('replaces and checks', [checkingTheApi])], byScenario)).toEqual([]);
  });
});

describe('the holes of a use case whose phrases read only some rows of a table', () => {
  const placing = (key: string) => ({ key, feature: 'test/features/ordering/place-order.feature', scenario: key, actions: ['Place an order'], outcomes: ['201'], gherkin: [] });
  const auditCreated = (status: string) =>
    effect('db:audit.events / db:audit.events.created', { systemName: 'db:audit.events.created', systemKey: 'db:audit.events', samples: [{ status }] });
  const holesOf = (scenarios: readonly unknown[], byScenario: Record<string, unknown>) =>
    useCaseHolesOf(scenarios as never, { byScenario } as unknown as Execution).map((holes) => holes.gaps.map(holeEffectKeyOf));
  const leavingPlaced = { status: 'passed', durationMs: 1, observedEffects: [auditCreated('CONFIRMED')], silentEffects: [auditCreated('PLACED')] };

  it('shows a hole on the table when every scenario that reads it leaves some of its rows unread', () => {
    expect(holesOf([placing('places'), placing('places gift wrapped')], { places: leavingPlaced, 'places gift wrapped': leavingPlaced })).toEqual([['db:audit.events']]);
  });

  it('shows no hole on the table when another scenario of the use case reads all of its rows', () => {
    const readingEveryRow = { status: 'passed', durationMs: 1, observedEffects: [auditCreated('PLACED')], silentEffects: [] };

    expect(holesOf([placing('places'), placing('places and reads every row')], { places: leavingPlaced, 'places and reads every row': readingEveryRow })).toEqual([]);
  });
});

describe('the scenarios of a hole', () => {

  it('does not flag a scenario that failed for what it left: nothing judges it unverified', () => {
    const holes = [{ action: 'Place an order', gaps: [{ system: 'db:audit.created' }] }] as unknown as UseCaseHoles[];
    const scenarios = [
      { name: 'places', actions: ['Place an order'] },
      { name: 'places and fails', actions: ['Place an order'] },
    ];
    const runs: Record<string, HoleRunReading> = {
      places: { status: 'passed', silentEffects: [{ system: 'db:audit.created' }] },
      'places and fails': { status: 'failed', silentEffects: [{ system: 'db:audit.created' }] },
    };

    expect(holeScenariosOf('Place an order', holes, scenarios, (scenario) => [runs[scenario.name]!]).map((each) => [each.scenario.name, each.produces])).toEqual([
      ['places', true],
      ['places and fails', false],
    ]);
  });

  it('lists the scenarios of the use case and flags those that produce one of its gaps', () => {
    const holes = [
      { action: 'Place an order', gaps: [{ system: 'mail:outbox → orderShare', systemName: 'mail:outbox:orderShare' }, { system: 'db:audit.created' }] },
      { action: 'Cancel an order', gaps: [{ system: 'db:ledger' }] },
    ] as unknown as UseCaseHoles[];
    const scenarios = [
      { name: 'places', actions: ['Place an order'] },
      { name: 'places twice', actions: ['Place an order', 'Cancel an order'] },
      { name: 'cancels', actions: ['Cancel an order'] },
      { name: 'places quietly', actions: ['Place an order'] },
      { name: 'reads', actions: [] },
    ];
    const runs: Record<string, HoleRunReading> = {
      places: { status: 'passed', silentEffects: [{ system: 'mail:outbox → orderShare', systemName: 'mail:outbox:orderShare' }] },
      'places twice': { status: 'passed', observedEffects: [{ system: 'db:audit' }] },
      cancels: { status: 'passed', silentEffects: [{ system: 'db:ledger.updated' }] },
    };
    const runOf = (scenario: { name: string }) => (runs[scenario.name] === undefined ? [] : [runs[scenario.name]!]);
    expect([
      holeScenariosOf('Place an order', holes, scenarios, runOf).map((each) => [each.scenario.name, each.produces]),
      holeScenariosOf('Cancel an order', holes, scenarios, runOf).map((each) => [each.scenario.name, each.produces]),
      holeScenariosOf('Ship a parcel', holes, scenarios, runOf).map((each) => [each.scenario.name, each.produces]),
    ]).toEqual([
      [
        ['places', true],
        ['places twice', true],
        ['places quietly', false],
      ],
      [
        ['places twice', false],
        ['cancels', true],
      ],
      [],
    ]);
  });
});

describe('the holes of each use case', () => {
  const scenarios = [
    {
      key: 'orders/a.feature:3|Place',
      feature: 'test/features/orders/a.feature',
      scenario: 'Place',
      label: 'places',
      actions: ['Place an order'],
    },
    {
      key: 'orders/a.feature:9|Place twice',
      feature: 'test/features/orders/a.feature',
      scenario: 'Place twice',
      label: 'places twice',
      actions: ['Place an order', 'GET /v1/stock'],
    },
    {
      feature: 'test/features/orders/b.feature',
      scenario: 'Cancel',
      label: 'cancels',
      actions: ['Cancel an order'],
    },
  ];
  const byScenario = {
    'orders/a.feature:3|Place': {
      status: 'passed',
      durationMs: 1,
      silentEffects: [
        effect('db:orders.created'),
        effect('mail → shop', { systemName: 'mail:shop' }),
      ],
      observedEffects: [effect('db:stock')],
    },
    'orders/a.feature:9|Place twice': {
      status: 'passed',
      durationMs: 1,
      silentEffects: [effect('db:orders.updated')],
      observedEffects: [effect('mail:shop')],
    },
    'b.feature|Cancel': {
      status: 'passed',
      durationMs: 1,
      silentEffects: [effect('db:orders.removed')],
      observedEffects: [],
    },
  };

  it('lists, for each action, the effects its scenarios produce and none of them checks, the most holed first', () => {
    expect(
      useCaseHolesOf(scenarios, { byScenario } as unknown as Execution),
    ).toEqual([
      {
        action: 'Place an order',
        gaps: [
          {
            system: 'db:orders.created',
            change: 'created',
            samples: [],
            example: {
              scenario: 'Place',
              label: 'places',
              feature: 'a.feature',
            },
            producers: [
              { scenario: 'Place', label: 'places', feature: 'a.feature' },
              {
                scenario: 'Place twice',
                label: 'places twice',
                feature: 'a.feature',
              },
            ],
          },
        ],
      },
      {
        action: 'GET /v1/stock',
        gaps: [
          {
            system: 'db:orders.updated',
            change: 'created',
            samples: [],
            example: {
              scenario: 'Place twice',
              label: 'places twice',
              feature: 'a.feature',
            },
            producers: [
              {
                scenario: 'Place twice',
                label: 'places twice',
                feature: 'a.feature',
              },
            ],
          },
        ],
      },
      {
        action: 'Cancel an order',
        gaps: [
          {
            system: 'db:orders.removed',
            change: 'created',
            samples: [],
            example: {
              scenario: 'Cancel',
              label: 'cancels',
              feature: 'b.feature',
            },
            producers: [
              { scenario: 'Cancel', label: 'cancels', feature: 'b.feature' },
            ],
          },
        ],
      },
    ]);
  });

  it('has no hole without a run', () => {
    expect(useCaseHolesOf(scenarios, null)).toEqual([]);
  });

  it('sees no hole in what a scenario that failed left: it stopped before the phrase that would have checked it', () => {
    const failed = {
      'orders/a.feature:3|Place': {
        status: 'failed',
        durationMs: 1,
        silentEffects: [effect('db:orders.created')],
        observedEffects: [],
      },
    };

    expect(useCaseHolesOf(scenarios, { byScenario: failed } as unknown as Execution)).toEqual([]);
  });
});

// A hole is told of the use case: an effect none of its scenarios checks. A scenario this run could not play its checks
// in (left out, not started, failed before them) still writes them, and the analysis reads what they check: an effect
// one of them writes a check of is no hole. A scenario the project skips by a hook checks nothing, at any run: its
// checks clear nothing. Nor do those of a refusal, which produces no change: on a table they only deny one.
describe('the holes of a use case some of whose scenarios could not play their checks', () => {
  const checking = (key: string, extra: Record<string, unknown> = {}) => ({
    text: 'the order is recorded',
    role: 'outcome',
    semantic: true,
    systems: [{ key, family: 'database', reading: 'change', ...extra }],
  });
  const placing = {
    key: 'orders/a.feature:3|Place',
    feature: 'test/features/orders/a.feature',
    scenario: 'Place',
    actions: ['Place an order'],
    outcomes: ['201'],
    gherkin: [],
  };
  const placingAndChecking = (outcomes: readonly string[], ...gherkin: readonly unknown[]) => ({
    key: 'orders/a.feature:9|Place and check',
    feature: 'test/features/orders/a.feature',
    scenario: 'Place and check',
    actions: ['Place an order'],
    outcomes,
    gherkin,
  });
  const placed = {
    'orders/a.feature:3|Place': {
      status: 'passed',
      durationMs: 1,
      silentEffects: [effect('db:orders.created')],
      observedEffects: [],
    },
  };
  const holesWith = (other: unknown, otherRun?: Record<string, unknown>) =>
    useCaseHolesOf([placing, other] as never, {
      byScenario: { ...placed, ...(otherRun === undefined ? {} : { 'orders/a.feature:9|Place and check': otherRun }) },
    } as unknown as Execution).map((holes) => [holes.action, holes.gaps.map(holeEffectKeyOf)]);

  it('sees no hole in an effect a scenario left out of the run checks: the whole suite checks it', () => {
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created')))).toEqual([]);
  });

  it('sees no hole in an effect a scenario Cucumber never started checks, nor one a scenario that failed before its checks does', () => {
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created')), { status: 'skipped', durationMs: 0, notStarted: true })).toEqual([]);
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created')), { status: 'failed', durationMs: 1, observedEffects: [] })).toEqual([]);
  });

  it('keeps the hole when the scenario that checks it was skipped by a hook of the project: no run checks it', () => {
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created')), { status: 'skipped', durationMs: 1 })).toEqual([['Place an order', ['db:orders']]]);
  });

  it('reads a check of a table as a check of its facets, and a check of a facet as one of its table', () => {
    const facetCreated = { 'orders/a.feature:3|Place': { status: 'passed', durationMs: 1, silentEffects: [effect('db:orders.lines.created')], observedEffects: [] } };
    const facetHolesWith = (other: unknown) =>
      useCaseHolesOf([placing, other] as never, { byScenario: facetCreated } as unknown as Execution).map((holes) => holes.gaps.map(holeEffectKeyOf));

    expect(facetHolesWith(placingAndChecking(['201'], checking('db:orders')))).toEqual([]);
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.lines.created')))).toEqual([]);
  });

  it('keeps the hole when the scenario that could not play is a refusal: its check only denies a change', () => {
    expect(holesWith(placingAndChecking(['403'], checking('db:orders.created')))).toEqual([['Place an order', ['db:orders']]]);
    expect(holesWith(placingAndChecking(['503'], checking('db:orders.created')))).toEqual([['Place an order', ['db:orders']]]);
    expect(holesWith(placingAndChecking([], { ...checking('db:orders.created'), expectsRefusal: true }))).toEqual([['Place an order', ['db:orders']]]);
    expect(holesWith(placingAndChecking([], { ...checking('db:orders.created'), businessRefusal: true }))).toEqual([['Place an order', ['db:orders']]]);
  });

  it('keeps the hole when that scenario checks another system, reads a state, or checks an absence', () => {
    expect(holesWith(placingAndChecking(['201'], checking('db:stock.created')))).toEqual([['Place an order', ['db:orders']]]);
    expect(holesWith(placingAndChecking(['201'], checking('db:orders', { reading: 'state' })))).toEqual([['Place an order', ['db:orders']]]);
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created', { absent: true })))).toEqual([['Place an order', ['db:orders']]]);
  });

  it('keeps the hole when that scenario played and passed: its check saw no such effect', () => {
    expect(holesWith(placingAndChecking(['201'], checking('db:orders.created')), { status: 'passed', durationMs: 1, observedEffects: [] })).toEqual([
      ['Place an order', ['db:orders']],
    ]);
  });

  it('keeps the hole of another use case the scenario does not play', () => {
    const cancelling = { ...placingAndChecking(['200'], checking('db:orders.created')), actions: ['Cancel an order'] };

    expect(holesWith(cancelling)).toEqual([['Place an order', ['db:orders']]]);
  });
});

describe('the holes of a use case played in several ways', () => {
  const FEATURE = 'test/features/ordering/place-order.feature';
  const placing = { key: 'places', feature: FEATURE, scenario: 'places', actions: ['Place an order'], outcomes: ['201'], gherkin: [] };
  const auditCreated = (status: string) => effect('db:audit.events / db:audit.events.created', { systemName: 'db:audit.events.created', systemKey: 'db:audit.events', samples: [{ status }] });

  it('keeps the hole a way of doing that passed left, though another way failed before its checks', () => {
    const checkingTheAudit = { text: 'the audit holds an event', role: 'outcome', semantic: true, systems: [{ key: 'db:audit.events', family: 'db', reading: 'change' }] };
    const byScenario = {
      places: { status: 'passed', durationMs: 1, observedEffects: [auditCreated('CONFIRMED')], silentEffects: [auditCreated('PLACED')] },
      'places · via the legacy route': { status: 'failed', durationMs: 1 },
    };
    const execution = { byScenario, variants: { places: [{ way: 'via the legacy route', key: 'places · via the legacy route', status: 'failed' }] } } as unknown as Execution;

    expect(useCaseHolesOf([{ ...placing, gherkin: [checkingTheAudit] }] as never, execution).map((holes) => holes.gaps.map(holeEffectKeyOf))).toEqual([['db:audit.events']]);
  });
});

