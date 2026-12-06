import { describe, expect, it } from 'vitest';
import type { Execution, ExecutionSummary } from '../../../../../../../src/model/facts/run/execution';
import { homeHeaderOf, type HomeHeaderFacts } from '../../../../../../../src/report/pages/run-report/back/home/header/home-header';
import type { HttpCoverage } from '../../../../../../../src/model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import type { CoverageScore } from '../../../../../../../src/model/judgements/project/synthesis';
import { inEnglish } from '../in-english';

const score = (over: Partial<CoverageScore> = {}): CoverageScore => ({
  coveredCases: 12,
  totalCases: 20,
  percent: 60,
  actions: 4,
  events: 0,
  complete: 1,
  actionCases: { covered: 12, total: 20 },
  eventCases: { covered: 0, total: 0 },
  writtenCases: 12,
  notPlayedCases: 0,
  notPlayedThroughWayCases: 0,
  failedCases: 0,
  ...over,
});

const http = (over: Partial<HttpCoverage> = {}): HttpCoverage => ({
  total: 10,
  covered: 4,
  percent: 40,
  excluded: 0,
  untested: [],
  routes: [],
  orphans: [],
  actionsWithoutRoute: 0,
  ...over,
});

const incompleteness = (over: Partial<Incompleteness> = {}): Incompleteness =>
  ({
    measuredWithRun: true,
    total: 8,
    complete: 5,
    semantic: 6,
    counts: {},
    scenarios: [],
    ...over,
  }) as Incompleteness;

const summary = (over: Partial<ExecutionSummary> = {}): ExecutionSummary => ({
  passed: 7,
  failed: 1,
  pending: 0,
  skipped: 0,
  other: 0,
  total: 8,
  variants: 0,
  durationMs: 100,
  endedAt: 1_793_278_800_000,
  scenarios: { passed: 7, failed: 1, other: 0, total: 8 },
  ...over,
});

const execution = (over: Partial<Execution> = {}): Execution => ({ summary: summary(), byScenario: {}, ...over }) as Execution;

const facts = (over: Partial<HomeHeaderFacts> = {}): HomeHeaderFacts => ({
  project: 'orders',
  synthesis: { score: score() },
  http: http(),
  incompleteness: incompleteness(),
  execution: execution(),
  quality: { percent: 70, scenarios: 8, withoutModel: 0, byDomain: [] },
  ...over,
});

const header = (over: Partial<HomeHeaderFacts> = {}) => inEnglish(homeHeaderOf(facts(over)));
const gauge = (kind: string, over: Partial<HomeHeaderFacts> = {}) => (header(over) as { gauges: { kind: string }[] }).gauges.find((each) => each.kind === kind);

describe('the title of the home (home.title, home.scope)', () => {
  it('names the project alone when the run played no stack and no filter', () => {
    expect((header({ execution: execution() }) as { title: unknown }).title).toEqual({ project: 'orders', scope: [] });
  });

  it('follows the name with the stacks, joined, then the filter and the share of the suite it plays', () => {
    const filtered = execution({
      stacks: ['rabbit', 'kafka'],
      filter: { tags: '@migrated', declared: 5, played: 3 },
    });

    expect((header({ execution: filtered }) as { title: unknown }).title).toEqual({
      project: 'orders',
      scope: ['on rabbit · kafka', '@migrated · 3/5'],
    });
  });

  it('keeps a title with no name when the project is unnamed but the run has a scope', () => {
    expect(
      (
        header({
          project: null,
          execution: execution({ stacks: ['rabbit'] }),
        }) as { title: unknown }
      ).title,
    ).toEqual({ project: '', scope: ['on rabbit'] });
  });

  it('names the branch of the run its address chose before its stack, even when the suite played on several stacks', () => {
    const matrix = { stacks: ['mysql', 'postgres'], scenarios: {}, divergent: [], played: { mysql: 4, postgres: 4 }, filters: {} };

    expect([
      (header({ branch: 'main', execution: execution({ stacks: ['mysql'] }) }) as { title: unknown }).title,
      (header({ branch: 'feat/x', execution: execution({ stacks: ['mysql', 'postgres'], matrix }) }) as { title: unknown }).title,
    ]).toEqual([
      { project: 'orders', scope: ['branch main', 'on mysql'] },
      { project: 'orders', scope: ['branch feat/x'] },
    ]);
  });

  it('has no title for an unnamed project without scope', () => {
    expect((header({ project: null }) as { title: unknown }).title).toEqual(null);
  });

  it('leaves the scope out when the suite played on several stacks, the banner telling them', () => {
    const matrix = {
      stacks: ['mysql', 'postgres'],
      scenarios: {},
      divergent: [],
      played: { mysql: 4, postgres: 4 },
      filters: {},
    };

    expect(
      (
        header({
          execution: execution({ stacks: ['mysql', 'postgres'], matrix }),
        }) as { title: unknown }
      ).title,
    ).toEqual({ project: 'orders', scope: [] });
  });
});

describe('the banner of the stacks (home.stacksBanner)', () => {
  it('has none for a run on one stack', () => {
    expect((header() as { stacksBanner: unknown }).stacksBanner).toEqual(null);
  });

  it('tells a suite played whole on each stack as its portability, each stack by its name', () => {
    const matrix = {
      stacks: ['mysql', 'postgres', 'sqlite'],
      scenarios: {},
      divergent: [],
      played: { mysql: 4, postgres: 4, sqlite: 4 },
      filters: {},
    };

    expect(
      (
        header({ execution: execution({ matrix }) }) as {
          stacksBanner: unknown;
        }
      ).stacksBanner,
    ).toEqual({
      migrating: false,
      title: 'Suite played on 3 stacks',
      stacks: ['mysql', 'postgres', 'sqlite'],
      divergent: null,
    });
  });

  it('tells a stack that plays part of the suite as a migration, each stack with what it played, the divergences counted', () => {
    const matrix = {
      stacks: ['rabbit', 'kafka'],
      scenarios: {},
      divergent: ['a.feature:3|Sell', 'a.feature:9|Ship'],
      played: { rabbit: 12, kafka: 5 },
      filters: { kafka: { tags: '@kafka', declared: 9 } },
    };

    expect(
      (
        header({ execution: execution({ matrix }) }) as {
          stacksBanner: unknown;
        }
      ).stacksBanner,
    ).toEqual({
      migrating: true,
      title: 'Project being migrated: 2 stacks tested',
      stacks: ['rabbit (whole suite, 12 scenarios)', 'kafka (@kafka, 5/9)'],
      divergent: '2 scenarios diverge',
    });
  });

  it('counts a single divergence in the singular', () => {
    const matrix = {
      stacks: ['mysql', 'postgres'],
      scenarios: {},
      divergent: ['a.feature:3|Sell'],
      played: { mysql: 1, postgres: 1 },
      filters: {},
    };

    expect(
      (
        header({ execution: execution({ matrix }) }) as {
          stacksBanner: unknown;
        }
      ).stacksBanner,
    ).toEqual({
      migrating: false,
      title: 'Suite played on 2 stacks',
      stacks: ['mysql', 'postgres'],
      divergent: '1 scenario diverges',
    });
  });
});

describe('the gauge of the cases (home.gauge.cases, home.gauge.cases.gap)', () => {
  it('shows the share of the expected cases covered, its fraction and its tier', () => {
    expect(gauge('cases')).toEqual({
      kind: 'cases',
      percent: 60,
      tier: 'mid',
      fraction: '12/20 cases',
      gap: [],
    });
  });

  it('colours each side of the thresholds', () => {
    const tiers = [49, 50, 79, 80].map(
      (percent) =>
        (
          gauge('cases', {
            synthesis: { score: score({ percent }) },
          }) as unknown as { tier: string }
        ).tier,
    );

    expect(tiers).toEqual(['low', 'mid', 'mid', 'high']);
  });

  it('tells, under the gauge, the cases written that the run did not prove, each part only when there are some', () => {
    const proved = score({
      coveredCases: 9,
      percent: 45,
      writtenCases: 12,
      notPlayedCases: 2,
      failedCases: 0,
    });

    expect(gauge('cases', { synthesis: { score: proved } })).toEqual({
      kind: 'cases',
      percent: 45,
      tier: 'low',
      fraction: '9/20 cases',
      gap: ['12 written', '2 not played'],
    });
  });

  it('tells nothing under the gauge when the run proved every case the suite writes', () => {
    expect(
      gauge('cases', {
        synthesis: { score: score({ coveredCases: 12, writtenCases: 12 }) },
      }),
    ).toEqual({
      kind: 'cases',
      percent: 60,
      tier: 'mid',
      fraction: '12/20 cases',
      gap: [],
    });
  });

  it('has no gauge of the cases without a score', () => {
    expect(gauge('cases', { synthesis: {} })).toEqual(undefined);
  });
});

describe('the gauge of the routes (home.gauge.routes)', () => {
  it('shows the share of the routes covered, its fraction and its tier', () => {
    expect(gauge('routes', { http: http({ total: 25, covered: 21, percent: 84 }) })).toEqual({
      kind: 'routes',
      percent: 84,
      tier: 'high',
      fraction: '21/25 routes',
      gap: [],
    });
  });

  it('tells under it the written routes no scenario proved, not played or failed, as the cases do', () => {
    expect(gauge('routes', { http: http({ total: 25, covered: 21, percent: 84, written: 24, notPlayed: 1, failed: 2 }) })).toMatchObject({ gap: ['24 written', '1 not played', '2 failed'] });
    expect(gauge('routes', { http: http({ total: 25, covered: 21, percent: 84, written: 21, notPlayed: 0, failed: 0 }) })).toMatchObject({ gap: [] });
  });

  it('tells under it how many routes are attached and how many of them are not covered, the failed ones said apart', () => {
    const attached = http({ total: 30, covered: 20, percent: 67, attached: 26, written: 24, withoutScenario: 2, notPlayed: 1, failed: 2, uncalled: 1 });

    expect(gauge('routes', { http: attached })).toMatchObject({ gap: ['26 attached', '6 of them not covered (2 failed)'] });
    expect(gauge('routes', { http: { ...attached, notPlayed: 3, failed: 0 } })).toMatchObject({ gap: ['26 attached', '6 of them not covered'] });
    expect(gauge('routes', { http: http({ total: 25, covered: 21, percent: 84, attached: 21, written: 21, withoutScenario: 0, notPlayed: 0, failed: 0, uncalled: 0 }) })).toMatchObject({ gap: [] });
  });

  it('has no gauge without an inventory of the routes', () => {
    expect(gauge('routes', { http: null })).toEqual(undefined);
  });
});

describe('the semantic scenarios (home.stat.semantic)', () => {
  it('shows the semantic scenarios over all, those to migrate, and a bar of their share', () => {
    expect(
      gauge('semantic', {
        incompleteness: incompleteness({ total: 8, semantic: 5 }),
      }),
    ).toEqual({
      kind: 'semantic',
      semantic: 5,
      total: 8,
      barPercent: 62.5,
      tier: 'mid',
      incomplete: '3 to migrate',
    });
  });

  it('draws an empty bar for a project without scenario', () => {
    expect(
      gauge('semantic', {
        incompleteness: incompleteness({ total: 0, semantic: 0 }),
      }),
    ).toEqual({
      kind: 'semantic',
      semantic: 0,
      total: 0,
      barPercent: 0,
      tier: 'low',
      incomplete: '0 to migrate',
    });
  });
});

describe('the last run (home.stat.lastRun)', () => {
  it('shows the scenarios passed over all, when the run ended, and always the passed and the failed', () => {
    const run = execution({
      summary: summary({
        scenarios: { passed: 8, failed: 0, other: 0, total: 8 },
      }),
    });

    expect(gauge('lastRun', { execution: run })).toEqual({
      kind: 'lastRun',
      run: {
        passed: 8,
        total: 8,
        endedAt: 1793278800000,
        failing: false,
        statuses: [{ said: '8 passed', failure: false }, { said: '0 failed', failure: false }],
        opens: null,
      },
    });
  });

  // On several stacks, the tile says what the console said, and where the run broke.
  it('counts a run on several stacks over all of them, ends it with the last stack, and names the stack a scenario failed on', () => {
    const matrix = {
      stacks: ['mysql + kafka', 'postgres + rabbit'],
      scenarios: {},
      divergent: [],
      played: { 'mysql + kafka': 2, 'postgres + rabbit': 2 },
      filters: {},
      verdict: { scenarios: { passed: 1, failed: 1, other: 0, total: 2 }, endedAt: 1793278900000, failedOn: [{ stack: 'postgres + rabbit', count: 1 }] },
    };
    const reference = execution({ summary: summary({ scenarios: { passed: 2, failed: 0, other: 0, total: 2 } }), stacks: matrix.stacks, matrix });

    expect(gauge('lastRun', { execution: reference })).toEqual({
      kind: 'lastRun',
      run: {
        passed: 1,
        total: 2,
        endedAt: 1793278900000,
        stacks: 2,
        failing: true,
        statuses: [{ said: '1 passed everywhere', failure: false }, { said: '1 failed on postgres + rabbit', failure: true }],
        opens: { href: '#homeMatrixSec', go: null },
      },
    });
  });

  it('names each other status a scenario ended on, only when some did', () => {
    const scenarios = {
      passed: 5,
      failed: 1,
      other: 2,
      unfinished: 1,
      byStatus: { ambiguous: 1, undefined: 1, skipped: 1 },
      total: 9,
    };

    expect(
      gauge('lastRun', {
        execution: execution({ summary: summary({ scenarios }) }),
      }),
    ).toEqual({
      kind: 'lastRun',
      run: {
        passed: 5,
        total: 9,
        endedAt: 1793278800000,
        failing: true,
        statuses: [{ said: '5 passed', failure: false }, { said: '1 failed', failure: true }, { said: '1 undefined', failure: true }, { said: '1 ambiguous', failure: true }, { said: '1 skipped', failure: false }],
        opens: null,
      },
    });
  });

  it('counts the executions of a model frozen before the scenarios were counted once', () => {
    const { scenarios: _scenarios, ...before } = summary({
      passed: 9,
      failed: 2,
      other: 1,
      total: 12,
    });

    expect(gauge('lastRun', { execution: execution({ summary: before }) })).toEqual({
      kind: 'lastRun',
      run: {
        passed: 9,
        total: 12,
        endedAt: 1793278800000,
        failing: true,
        statuses: [{ said: '9 passed', failure: false }, { said: '2 failed', failure: true }, { said: '1 undefined', failure: true }],
        opens: null,
      },
    });
  });

  it('marks a run failing on an undefined scenario, as its exit code does, though none failed', () => {
    const scenarios = { passed: 7, failed: 0, other: 1, byStatus: { undefined: 1 }, total: 8 };

    expect(gauge('lastRun', { execution: execution({ summary: summary({ scenarios }) }) })).toMatchObject({
      run: { failing: true, statuses: [{ said: '7 passed', failure: false }, { said: '0 failed', failure: false }, { said: '1 undefined', failure: true }] },
    });
  });

  it('does not mark a run failing on a skipped scenario, nor on one to do played without strict mode', () => {
    const scenarios = { passed: 6, failed: 0, other: 0, byStatus: { skipped: 1, pending: 1 }, total: 8 };

    expect(gauge('lastRun', { execution: execution({ summary: summary({ scenarios, notStrict: true }) }) })).toMatchObject({
      run: { failing: false, statuses: [{ said: '6 passed', failure: false }, { said: '0 failed', failure: false }, { said: '1 to do', failure: false }, { said: '1 skipped', failure: false }] },
    });
  });

  it('says there is no run yet without a run', () => {
    expect(gauge('lastRun', { execution: null })).toEqual({
      kind: 'lastRun',
      run: null,
    });
  });

  it('has no date for a run that kept none', () => {
    const { endedAt: _endedAt, ...undated } = summary();

    expect(gauge('lastRun', { execution: execution({ summary: undated }) })).toEqual({
      kind: 'lastRun',
      run: {
        passed: 7,
        total: 8,
        endedAt: null,
        failing: true,
        statuses: [{ said: '7 passed', failure: false }, { said: '1 failed', failure: true }],
        opens: null,
      },
    });
  });
});

describe('where the last run leads (home.stat.lastRun, opens)', () => {
  const failed = (keys: readonly string[], tally: { passed: number; failed: number; total: number }) =>
    execution({
      summary: summary({ scenarios: { ...tally, other: 0 } }),
      byScenario: Object.fromEntries([...keys.map((key) => [key, { status: 'failed', durationMs: 1 }]), ['features/a.feature:3|Passes', { status: 'passed', durationMs: 1 }]]),
    });
  const opens = (run: Execution) => (gauge('lastRun', { execution: run }) as unknown as { run: { opens: unknown } }).run.opens;

  it('opens the one scenario that failed on a single stack, by its address', () => {
    expect(opens(failed(['features/accounts/account-details.feature:11|A customer reads the account details'], { passed: 19, failed: 1, total: 20 }))).toEqual({
      href: '#tab=explorer&explore=scenario&scenario=features%2Faccounts%2Faccount-details.feature%3A11',
      go: 'See the scenario at fault',
    });
  });

  it('opens the list of the failures when several scenarios failed on a single stack', () => {
    expect(opens(failed(['features/a.feature:1|One', 'features/b.feature:2|Two'], { passed: 18, failed: 2, total: 20 }))).toEqual({ href: '#tab=explorer&explore=failures', go: 'See the 2 scenarios at fault' });
  });

  it('opens the way that failed when the one failing scenario passed by default', () => {
    const order = 'features/ordering/place-order.feature:14|An order is confirmed';
    const variant = `${order} · via the legacy route`;
    const run = execution({
      summary: summary({ scenarios: { passed: 19, failed: 1, other: 0, total: 20 } }),
      byScenario: { [order]: { status: 'passed', durationMs: 1 }, [variant]: { status: 'failed', durationMs: 1 } },
      variants: { [order]: [{ way: 'the legacy route', key: variant, status: 'failed' }] },
    });

    expect(opens(run)).toEqual({
      href: '#tab=explorer&explore=scenario&scenario=features%2Fordering%2Fplace-order.feature%3A14&way=the+legacy+route',
      go: 'See the scenario at fault',
    });
  });

  it('opens the default way of the one failing scenario when it failed by default and through another way, as its row in the failures does', () => {
    const order = 'features/ordering/place-order.feature:14|An order is confirmed';
    const run = execution({
      summary: summary({ scenarios: { passed: 19, failed: 1, other: 0, total: 20 } }),
      byScenario: { [order]: { status: 'failed', durationMs: 1 }, [`${order} · via the legacy route`]: { status: 'failed', durationMs: 1 } },
      variants: { [order]: [{ way: 'the legacy route', key: `${order} · via the legacy route`, status: 'failed' }] },
    });

    expect(opens(run)).toEqual({ href: '#tab=explorer&explore=scenario&scenario=features%2Fordering%2Fplace-order.feature%3A14', go: 'See the scenario at fault' });
  });

  it('opens the one scenario that fails the run by an ambiguous step, though none failed', () => {
    const run = execution({
      summary: summary({ scenarios: { passed: 19, failed: 0, other: 1, byStatus: { ambiguous: 1 }, total: 20 } }),
      byScenario: { 'features/cart/add.feature:4|A customer adds a product to the cart': { status: 'ambiguous', durationMs: 1 }, 'features/a.feature:3|Passes': { status: 'passed', durationMs: 1 } },
    });

    expect(opens(run)).toEqual({ href: '#tab=explorer&explore=scenario&scenario=features%2Fcart%2Fadd.feature%3A4', go: 'See the scenario at fault' });
  });

  it('leads nowhere when a scenario to do did not fail a run played without strict mode', () => {
    const run = execution({
      summary: summary({ notStrict: true, scenarios: { passed: 19, failed: 0, other: 0, byStatus: { pending: 1 }, total: 20 } }),
      byScenario: { 'features/cart/add.feature:4|A customer adds a product to the cart': { status: 'pending', durationMs: 1 } },
    });

    expect(opens(run)).toBeNull();
  });

  it('leads nowhere from a model frozen before the tally kept its statuses, when no scenario fails the run', () => {
    const { scenarios: _scenarios, ...before } = summary({ passed: 19, failed: 0, other: 1, total: 20 });
    const run = execution({ summary: before, byScenario: { 'features/cart/add.feature:4|A customer adds a product to the cart': { status: 'unknown', durationMs: 1 } } });

    expect(opens(run)).toBeNull();
  });

  it('leads nowhere when nothing failed on a single stack', () => {
    expect(opens(failed([], { passed: 20, failed: 0, total: 20 }))).toBeNull();
  });
});

describe('the gauges of the band, in their order', () => {
  it('heads the band with the cases, the routes, the semantic scenarios and the last run', () => {
    expect((header() as { gauges: { kind: string }[] }).gauges.map((each) => each.kind)).toEqual(['cases', 'routes', 'semantic', 'lastRun']);
  });

  it('shows the semantic rating instead of the semantic scenarios and the last run, for a model frozen before them', () => {
    expect((header({ incompleteness: null }) as { gauges: unknown }).gauges).toEqual([
      {
        kind: 'cases',
        percent: 60,
        tier: 'mid',
        fraction: '12/20 cases',
        gap: [],
      },
      { kind: 'routes', percent: 40, tier: 'low', fraction: '4/10 routes', gap: [] },
      { kind: 'quality', percent: 70, tier: 'mid' },
    ]);
  });

  it('shows neither for a model frozen before both', () => {
    expect(
      (
        header({ incompleteness: null, quality: null, http: null }) as {
          gauges: { kind: string }[];
        }
      ).gauges.map((each) => each.kind),
    ).toEqual(['cases']);
  });
});
