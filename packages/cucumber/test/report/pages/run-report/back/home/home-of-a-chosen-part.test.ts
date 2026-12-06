import { describe, expect, it } from 'vitest';
import { homeViewOf } from '../../../../../../src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../../../../src/report/pages/run-report/document/upgraded-model';
import { everyScenario, legacy, placed, reportOf, restocked, runOf } from '../../../../../model/judgements/project/run/partly-played-suite';

// The suite: « Place an order » (nominal and 401 written), « Cancel an order » (nominal written, 401 and 404 not),
// three use cases of the catalog and one an event triggers; one route, GET /stock, has no use case. The run played the scenario that places an order.
const home = homeViewOf(upgradedModelOf(reportOf([runOf(placed, [{ method: 'POST', path: '/orders' }])])));
const wholeHome = homeViewOf(upgradedModelOf(reportOf(everyScenario.map((model) => runOf(model)), 'whole')));

const gaugeOf = (view: typeof home, kind: string) => view.header.gauges.find((gauge) => gauge.kind === kind) as { fraction?: { params?: Record<string, unknown> } } | undefined;
const tracksOf = (view: typeof home) => [...view.tracks.shown, ...view.tracks.folded].map((track) => track.kind);

describe('the home of a run that played a part of the suite chosen by hand', () => {
  it('counts its cases on the use case played: one proven of the two it expects', () => {
    expect(gaugeOf(home, 'cases')?.fraction?.params).toEqual({ covered: 1, total: 2 });
  });

  it('counts its routes on those the use case played declares', () => {
    expect(gaugeOf(home, 'routes')?.fraction?.params).toEqual({ covered: 1, total: 1 });
  });

  it('asks no case to write for a use case the run did not play', () => {
    expect(tracksOf(home)).not.toContain('cases');
    expect(tracksOf(wholeHome)).toContain('cases');
  });

  it('lists the domain of the use case played, and no domain the run left out', () => {
    expect(home.domains.rows.map((row) => row.domain)).toEqual(['orders']);
    expect(wholeHome.domains.rows.map((row) => row.domain).sort()).toEqual(['catalog', 'orders']);
  });

  it('says of a case written in a scenario left out that this run did not play it, naming no stack', () => {
    const [orders] = home.domains.rows;
    const cells = orders!.matrix.state === 'tables' ? orders!.matrix.tables.flatMap((table) => table.rows.flatMap((row) => row.cells)) : [];

    expect(cells.filter((cell) => cell.state === 'unproven').map((cell) => (cell as { hint: { key: string } }).hint.key)).toEqual(['case.writtenNotPlayedHere']);
  });

  it('asks no question of a use case the run did not play', () => {
    const asked = JSON.stringify(home.questions);

    expect(asked).not.toContain('Cancel an order');
    expect(JSON.stringify(wholeHome.questions)).toContain('Cancel an order');
  });

  it('sends the routes no use case declares to a run of the whole suite, without counting those this run called', () => {
    const uncovered = home.uncovered;

    expect(uncovered?.state).toBe('groups');
    expect(uncovered?.state === 'groups' ? uncovered.groups.flatMap((group) => group.split) : ['?']).toEqual([]);
    expect(uncovered?.state === 'groups' ? uncovered.note.map((note) => (note as { key: string }).key) : []).toEqual(['home.uncovered.wholeRunToMeasure']);
  });

  // Of the seven scenarios, five play a declared use case by a When: the one an event triggers and the old one play none.
  it('counts the scenarios that play no use case across the suite, a scenario of a use case left out not among them', () => {
    const unattachedOf = (view: typeof home) => (view.details.nominal?.hint ?? []).filter((text) => (text as { key?: string }).key === 'home.more.nominalUnattached').map((text) => (text as { params?: unknown }).params);

    expect(unattachedOf(home)).toEqual([{ count: 2 }]);
    expect(unattachedOf(wholeHome)).toEqual([{ count: 2 }]);
  });

  it('draws no plane of the domains, which compares them across the whole suite', () => {
    expect(home.explanations.plane).toBeNull();
    expect(wholeHome.explanations.plane).not.toBeNull();
  });
});

describe('the home of a run of a part that played no use case', () => {
  const unmigrated = homeViewOf(upgradedModelOf(reportOf([runOf(legacy)])));

  it('does not say the project declares no use case, which it does', () => {
    expect(JSON.stringify(unmigrated.blind ?? null)).not.toContain('blind.useCases');
  });
});

describe('the home of a run of a part whose use cases declare no route', () => {
  it('shows no gauge of the routes, having none to count', () => {
    const receiving = homeViewOf(upgradedModelOf(reportOf([runOf(restocked)])));

    expect(receiving.header.gauges.map((gauge) => gauge.kind)).not.toContain('routes');
  });
});
