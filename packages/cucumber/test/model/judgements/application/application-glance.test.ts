import { describe, expect, it } from 'vitest';
import { applicationGlanceOf } from '../../../../src/model/judgements/application/application-glance';
import type { ProjectGlance } from '../../../../src/model/judgements/project/project-glance';

const run = (failingTheRun: number): ProjectGlance['run'] => ({ passed: 10 - failingTheRun, failingTheRun, failingByStatus: failingTheRun > 0 ? [{ status: 'failed' as const, count: failingTheRun }] : [], total: 10, executions: 10, variants: 0, durationMs: 1000, at: new Date('2026-10-06T10:00:00Z'), failing: [] });

const big: ProjectGlance = {
  scenarios: 203,
  scenariosWithOneAct: 200,
  run: run(0),
  gauges: [
    { key: 'cases', percent: 50, covered: 100, total: 200 },
    { key: 'routes', percent: 80, covered: 80, total: 100 },
    { key: 'quality', percent: 80 },
  ],
};
const small: ProjectGlance = {
  scenarios: 10,
  scenariosWithOneAct: 10,
  run: run(2),
  gauges: [
    { key: 'cases', percent: 100, covered: 10, total: 10 },
    { key: 'quality', percent: 20 },
  ],
};

describe("an application's gauges", () => {
  it('add up the services — the ratio of the sums, never the mean of the percentages', () => {
    const glance = applicationGlanceOf([
      { name: 'api', glance: big },
      { name: 'front', glance: small },
    ]);

    expect(glance.gauges).toEqual([
      // (100 + 10) / (200 + 10): the mean of 50 % and 100 % would say 75.
      { key: 'cases', percent: 52.4, covered: 110, total: 210 },
      { key: 'routes', percent: 80, covered: 80, total: 100 },
      // Weighed by the scenarios of one act: (80 × 200 + 20 × 10) / 210.
      { key: 'quality', percent: 77.1 },
    ]);
  });

  it('count the services, their scenarios, and name those whose last run failed, by a single scenario too', () => {
    const glance = applicationGlanceOf([{ name: 'api', glance: big }, { name: 'front', glance: small }, { name: 'worker', glance: { ...small, run: run(1) } }, { name: 'new' }]);

    // 203 + 10 + 10 scenarios, and front fails 2 of its scenarios, worker 1.
    expect([glance.services, glance.scenarios, glance.failing]).toEqual([4, 223, ['front', 'worker']]);
  });

  it('leave out a gauge no service measures', () => {
    expect(applicationGlanceOf([{ name: 'new' }]).gauges).toEqual([]);
  });

  // The actions of a front and the cases of a back are not one population, the cases of its use cases are.
  it("adds a front's actions and rights to its own gauges, and the cases of its use cases to the back's", () => {
    const storefront: ProjectGlance = {
      scenarios: 94,
      gauges: [
        { key: 'actions', percent: 64, covered: 50, total: 78 },
        { key: 'rights', percent: 76, covered: 19, total: 25 },
        { key: 'cases', percent: 100, covered: 2, total: 2 },
      ],
    };

    const glance = applicationGlanceOf([
      { name: 'api', glance: big },
      { name: 'storefront', glance: storefront },
    ]);

    expect(glance.gauges.filter((gauge) => gauge.key !== 'quality')).toEqual([
      { key: 'cases', percent: 50.5, covered: 102, total: 202 },
      { key: 'routes', percent: 80, covered: 80, total: 100 },
      { key: 'actions', percent: 64.1, covered: 50, total: 78 },
      { key: 'rights', percent: 76, covered: 19, total: 25 },
    ]);
  });
});
