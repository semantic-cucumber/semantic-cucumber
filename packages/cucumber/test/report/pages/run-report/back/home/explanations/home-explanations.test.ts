import { describe, expect, it } from 'vitest';
import type { Execution } from '../../../../../../../src/model/facts/run/execution';
import { homeExplanationsOf, type HomeExplanationsFacts } from '../../../../../../../src/report/pages/run-report/back/home/explanations/home-explanations';
import type { HttpCoverage } from '../../../../../../../src/model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import type { CoverageScore, DomainCoverage } from '../../../../../../../src/model/judgements/project/synthesis';
import { inEnglish } from '../in-english';
import { buildSynthesis } from '../../../../../../../src/model/judgements/project/synthesis';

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

const depth = (domain: string, coveredCases: number, totalCases: number): DomainCoverage =>
  ({
    domain,
    actions: 1,
    events: 0,
    coveredCases,
    totalCases,
    percent: Math.round((100 * coveredCases) / totalCases),
  }) as DomainCoverage;

const breadth = (domain: string, covered: number, total: number) => ({
  domain,
  covered,
  total,
  percent: total === 0 ? 0 : Math.round((100 * covered) / total),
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

const run = {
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
} as Execution;

const facts = (over: Partial<HomeExplanationsFacts> = {}): HomeExplanationsFacts => ({
  project: 'orders',
  synthesis: {
    score: score(),
    domains: [depth('order', 6, 10), depth('billing', 6, 10)],
  },
  http: http(),
  domainCoverage: {
    perDomain: [breadth('order', 3, 5)],
    routesOutsideDomains: 5,
  },
  scenariosWithOneAct: [{ domain: 'order' }, { domain: 'billing' }],
  incompleteness: incompleteness(),
  execution: run,
  quality: { percent: 70, scenarios: 8, withoutModel: 0, byDomain: [] },
  ...over,
});

const explained = (over: Partial<HomeExplanationsFacts> = {}) => inEnglish(homeExplanationsOf(facts(over))) as Record<string, unknown>;

describe('the explanation of the cases (home.explain.cases)', () => {
  it('defines the cases with their fraction, says a run proves them, and reads the plane drawn under it', () => {
    expect(explained().cases).toEqual({
      definition: [
        '<b>Case coverage.</b> It is the depth of your tests. Each use case should test the nominal case, the unauthenticated and the resource not found when they apply, and the forbidden when its access asks for a particular right (restricted). This is the share of these cases a scenario checks: 12 of 20. It is about these answers. A computation, a state transition or a duplicate does not count in it. On a route, a 403 answer covers the forbidden case, whatever the reason of the refusal.',
        ' With a run, only a passed scenario counts.',
      ],
      reading: 'The plane crosses, for the project and each of its domains, this depth with the breadth, the covered routes.',
    });
  });

  it('adds the sentence of the messages when the score counts cases of messages, and leaves out the run without one', () => {
    expect(
      explained({
        synthesis: { score: score({ events: 2 }), domains: [] },
        execution: null,
      }).cases,
    ).toEqual({
      definition: [
        '<b>Case coverage.</b> It is the depth of your tests. Each use case should test the nominal case, the unauthenticated and the resource not found when they apply, and the forbidden when its access asks for a particular right (restricted). This is the share of these cases a scenario checks: 12 of 20. It is about these answers. A computation, a state transition or a duplicate does not count in it. On a route, a 403 answer covers the forbidden case, whatever the reason of the refusal.',
        ' A use case a message triggers expects the nominal case and the failure of an external API or a mail provider it calls after the message, when a Then after the message checks that system. Otherwise another handler of the same message may have made the call, and the failure is only suggested.',
      ],
      reading: 'The plane crosses, for the project and each of its domains, this depth with the breadth, the covered routes.',
    });
  });

  it('leaves out the sentence of the messages for a service that only publishes its messages', () => {
    const publishing = buildSynthesis([], [], [{ id: 'OrderConfirmed', topic: 'orders', domain: 'orders', scenarios: 1, reactions: [], useCases: [], covered: true }]);

    expect(explained({ synthesis: { score: publishing.score, domains: [] }, execution: null }).cases).not.toMatchObject({ definition: expect.arrayContaining([' A use case a message triggers expects the nominal case and the failure of an external API or a mail provider it calls after the message, when a Then after the message checks that system. Otherwise another handler of the same message may have made the call, and the failure is only suggested.']) });
    expect(explained({ synthesis: { score: publishing.score, domains: [] }, execution: null }).cases).toBeDefined();
  });

  it('reads no plane without an inventory of the routes', () => {
    expect(explained({ http: null, domainCoverage: null }).cases).toEqual({
      definition: [
        '<b>Case coverage.</b> It is the depth of your tests. Each use case should test the nominal case, the unauthenticated and the resource not found when they apply, and the forbidden when its access asks for a particular right (restricted). This is the share of these cases a scenario checks: 12 of 20. It is about these answers. A computation, a state transition or a duplicate does not count in it. On a route, a 403 answer covers the forbidden case, whatever the reason of the refusal.',
        ' With a run, only a passed scenario counts.',
      ],
      reading: null,
    });
  });

  it('has none without a score', () => {
    expect(explained({ synthesis: { domains: [] } }).cases).toEqual(null);
  });
});

describe('the explanation of the routes (home.explain.routes)', () => {
  it('defines the covered routes with their fraction, and reads the plane drawn under it', () => {
    expect(explained().routes).toEqual({
      definition: [
        "<b>Covered routes.</b> It is the breadth of your semantic tests, that is the share of the API's routes that a passed scenario calls while playing the use case declaring them — 4 of 10. A route is attached as soon as a use case declares it. Under the gauge, the report shows how many attached routes are not covered, singling out those whose scenario failed. An attached route is not covered when no scenario plays its use case, when its scenarios were not played or failed, or when a passed scenario played its use case without calling it.",
      ],
      reading: 'The plane crosses, for the project and each of its domains, this breadth with the depth, the case coverage.',
    });
  });

  it('has none without an inventory of the routes', () => {
    expect(explained({ http: null, domainCoverage: null }).routes).toEqual(null);
  });
});

describe('the explanation of the semantic scenarios (home.explain.semantic)', () => {
  it('defines them, and leads to the scenarios left to migrate', () => {
    expect(explained({ incompleteness: incompleteness({ total: 8, semantic: 5 }) }).semantic).toEqual({
      definition:
        '<b>Semantic scenarios.</b> The library can analyse these scenarios in full. All their steps are semantic and recognised, and their single When plays a declared use case. The observed effects can thus be attributed to that When. The gaps in their tests, such as a stub never called or an outage never met, are counted in the way forward Fill the holes.',
      toMigrate: 'See the 3 scenarios to migrate',
    });
  });

  it('leads nowhere once every scenario is semantic', () => {
    expect(explained({ incompleteness: incompleteness({ total: 8, semantic: 8 }) }).semantic).toEqual({
      definition:
        '<b>Semantic scenarios.</b> The library can analyse these scenarios in full. All their steps are semantic and recognised, and their single When plays a declared use case. The observed effects can thus be attributed to that When. The gaps in their tests, such as a stub never called or an outage never met, are counted in the way forward Fill the holes.',
      toMigrate: null,
    });
  });

  it('has none for a model frozen before them', () => {
    expect(explained({ incompleteness: null }).semantic).toEqual(null);
  });
});

describe('the explanation of the semantic rating (home.explain.quality)', () => {
  it('defines the rating, counts the scenarios without a model, and bars the domains from the worst', () => {
    const quality = {
      percent: 64,
      scenarios: 9,
      withoutModel: 2,
      byDomain: [
        { domain: 'order', percent: 82, scenarios: 4 },
        { domain: 'billing', percent: 31, scenarios: 3 },
        { domain: 'shipping', percent: 55, scenarios: 2 },
      ],
    };

    expect(explained({ quality }).quality).toEqual({
      definition: [
        "<b>Semantic rating.</b> This rating measures the share of the scenario's information the library can analyse. The scale is 10 points: 3 for a named use case, 2 for a recognised actor, 2 for a checked result, up to 2 by the share of semantic steps, and 1 for measured inputs or effects.<br>For a scenario a message triggers, with neither actor nor result, the rating is computed on the 6 points left. For a scenario of a front, where no status is captured, it is computed on 8 points. A scenario of a front that plays no use case therefore cannot go above 5 points out of 8. The ratings are turned into percentages, and their average gives the project's rating.",
        ' 2 scenarios remain without a semantic model.',
      ],
      byDomain: [
        { domain: 'billing', percent: 31, tier: 'low' },
        { domain: 'shipping', percent: 55, tier: 'mid' },
        { domain: 'order', percent: 82, tier: 'high' },
      ],
    });
  });

  it('says nothing of the scenarios without a model when there is none', () => {
    expect(
      explained({
        quality: { percent: 70, scenarios: 8, withoutModel: 0, byDomain: [] },
      }).quality,
    ).toEqual({
      definition: [
        "<b>Semantic rating.</b> This rating measures the share of the scenario's information the library can analyse. The scale is 10 points: 3 for a named use case, 2 for a recognised actor, 2 for a checked result, up to 2 by the share of semantic steps, and 1 for measured inputs or effects.<br>For a scenario a message triggers, with neither actor nor result, the rating is computed on the 6 points left. For a scenario of a front, where no status is captured, it is computed on 8 points. A scenario of a front that plays no use case therefore cannot go above 5 points out of 8. The ratings are turned into percentages, and their average gives the project's rating.",
      ],
      byDomain: [],
    });
  });

  it('has none without a rating', () => {
    expect(explained({ quality: null }).quality).toEqual(null);
  });
});

describe('the plane of breadth by depth (home.plane, home.plane.detail)', () => {
  it('places each domain measured on both axes with the fractions its point tells, and the project with its own', () => {
    const plane = explained({
      synthesis: {
        score: score(),
        domains: [depth('order', 6, 10), depth('billing', 3, 12)],
      },
      domainCoverage: {
        perDomain: [breadth('order', 3, 5), breadth('billing', 1, 4)],
        routesOutsideDomains: 1,
      },
    }).plane;

    expect(plane).toEqual({
      points: [
        {
          domain: 'order',
          breadth: 60,
          depth: 60,
          routes: { covered: 3, total: 5 },
          cases: { covered: 6, total: 10 },
          detail: { routes: '3/5 routes', cases: '6/10 cases' },
        },
        {
          domain: 'billing',
          breadth: 25,
          depth: 25,
          routes: { covered: 1, total: 4 },
          cases: { covered: 3, total: 12 },
          detail: { routes: '1/4 routes', cases: '3/12 cases' },
        },
      ],
      project: {
        breadth: 40,
        depth: 60,
        routes: { covered: 4, total: 10 },
        cases: { covered: 12, total: 20 },
        detail: { routes: '4/10 routes', cases: '12/20 cases' },
      },
      outside: [],
      routesOutsideDomains: '1 route of the API belongs to no domain: it only counts in the breadth of the project.',
    });
  });

  it('names the domains outside the plane by what they lack, and counts the routes of no domain', () => {
    const plane = explained({
      synthesis: {
        score: score(),
        domains: [depth('order', 6, 10), depth('billing', 3, 12)],
      },
      domainCoverage: {
        perDomain: [breadth('order', 3, 5), breadth('stock', 0, 2)],
        routesOutsideDomains: 3,
      },
      scenariosWithOneAct: [{ domain: 'order' }, { domain: 'billing' }, { domain: 'reviews' }],
    }).plane as { outside: unknown; routesOutsideDomains: unknown };

    expect({
      outside: plane.outside,
      routesOutsideDomains: plane.routesOutsideDomains,
    }).toEqual({
      outside: [
        { reason: 'withoutUseCase', domains: ['stock'] },
        { reason: 'withoutRoute', domains: ['billing'] },
        { reason: 'withNeither', domains: ['reviews'] },
      ],
      routesOutsideDomains: '3 routes of the API belong to no domain: they only count in the breadth of the project.',
    });
  });

  it('counts no route outside the domains when each belongs to one', () => {
    const plane = explained({
      domainCoverage: {
        perDomain: [breadth('order', 3, 10)],
        routesOutsideDomains: 0,
      },
    }).plane as { routesOutsideDomains: unknown };

    expect(plane.routesOutsideDomains).toEqual(null);
  });

  it('has no plane without an inventory of the routes', () => {
    expect(explained({ http: null, domainCoverage: null }).plane).toEqual(null);
  });

  it('has no plane without a score', () => {
    expect(explained({ synthesis: { domains: [] } }).plane).toEqual(null);
  });
});
