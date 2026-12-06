import { describe, expect, it } from 'vitest';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { coverageShownOf } from '../../../../../src/model/judgements/project/run/coverage-shown';
import { analysis, cancelled, everyScenario, inventory, legacy, placed, reportOf, restocked, runOf, viewed } from './partly-played-suite';

describe('the report of a run that says it played a part of the suite chosen by hand', () => {
  const report = reportOf([runOf(placed, [{ method: 'POST', path: '/orders' }])]);

  it('keeps the figures of the whole suite, and holds apart those of the use cases the run played', () => {
    expect(report.synthesis.score.actions).toBe(6);
    expect(report.http).toMatchObject({ total: 6, covered: 1 });
    expect(report.playedPart?.useCases).toEqual(['Place an order']);
  });

  it('counts the cases of the use cases played, a case written in a scenario the run left out among the written ones', () => {
    expect(report.playedPart?.synthesis.score).toMatchObject({ actions: 1, coveredCases: 1, writtenCases: 2, notPlayedCases: 1 });
    expect(report.playedPart?.synthesis.domains.map((domain) => domain.actions)).toEqual([1]);
  });

  it('counts the routes the use cases played declare, and those the run proved among them', () => {
    expect(report.playedPart?.http).toMatchObject({ total: 1, covered: 1, percent: 100 });
  });

  it('joins a route to the inventory whatever the name of its parameter', () => {
    const cancelling = reportOf([runOf(cancelled, [{ method: 'DELETE', path: '/orders/o-1' }])]);

    expect(cancelling.playedPart?.http).toMatchObject({ total: 1, covered: 1 });
  });

  it('counts no route as covered for a call that reached the route of a use case the run did not play', () => {
    const viewing = reportOf([runOf(viewed, [{ method: 'GET', path: '/products/featured' }])]);

    expect(viewing.playedPart?.http).toMatchObject({ total: 1, covered: 0 });
  });

  it('counts the routes of the part under the tags of each domain, a domain whose use cases played declare none keeping a line without a route', () => {
    const tagged = { routes: [{ method: 'POST', path: '/orders', tag: 'orders' }, { method: 'DELETE', path: '/orders/{orderId}', tag: 'orders' }, { method: 'GET', path: '/products', tag: 'catalog' }] };
    const placing = buildReportModel(analysis, { runs: [{ ...runOf(placed, [{ method: 'POST', path: '/orders' }]), suitePlayed: 'part' }], http: tagged });

    expect(placing.playedPart?.routesByDomain).toEqual([
      { domain: 'catalog', covered: 0, total: 0, percent: 0 },
      { domain: 'orders', tags: ['orders'], covered: 1, total: 1, percent: 100 },
    ]);
  });

  it('counts the use case an event triggers once a scenario receiving it was played, with that event', () => {
    const receiving = reportOf([runOf(restocked)]);

    expect(receiving.playedPart?.useCases).toEqual(['Announce a product back in stock']);
    expect(receiving.playedPart?.synthesis.score).toMatchObject({ actions: 1, events: 1 });
  });

  it('counts no use case when the scenarios played play none', () => {
    const unmigrated = reportOf([runOf(legacy)]);

    expect(unmigrated.playedPart?.useCases).toEqual([]);
    expect(unmigrated.playedPart?.synthesis.score).toMatchObject({ actions: 0, totalCases: 0 });
  });
});

describe('the report of a run that says it played the whole suite', () => {
  it('holds no figures apart, whatever the scenarios it played', () => {
    expect(reportOf(everyScenario.map((model) => runOf(model)), 'whole').playedPart).toBeUndefined();
    expect(reportOf([runOf(placed)], 'whole').playedPart).toBeUndefined();
  });

  it('holds none apart for the share of a stack narrower than the default one: its totals stay those of the suite', () => {
    expect(reportOf([runOf(placed)], 'narrowerStack').playedPart).toBeUndefined();
  });

  it('holds none either without a run', () => {
    expect(buildReportModel(analysis, { http: inventory }).playedPart).toBeUndefined();
  });
});

describe('the coverage a page or the console shows', () => {
  it('is that of the whole suite after a run of the whole suite', () => {
    const whole = reportOf(everyScenario.map((model) => runOf(model)), 'whole');

    expect(coverageShownOf(whole)).toEqual({ ofThePlayedPart: false, synthesis: whole.synthesis, http: whole.http, domainCoverage: whole.domainCoverage, actions: whole.actions });
  });

  it('is that of the use cases played after a run of part of the suite, their use cases alone listed', () => {
    const partial = reportOf([runOf(placed, [{ method: 'POST', path: '/orders' }])]);
    const shown = coverageShownOf(partial);

    expect(shown.ofThePlayedPart).toBe(true);
    expect(shown.synthesis.score).toMatchObject({ actions: 1, coveredCases: 1 });
    expect(shown.http).toMatchObject({ total: 1, covered: 1 });
    expect(shown.actions.map((action) => action.name)).toEqual(['Place an order']);
  });
});
