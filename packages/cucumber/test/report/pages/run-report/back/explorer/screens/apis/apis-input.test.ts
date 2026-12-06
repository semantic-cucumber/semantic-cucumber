import { describe, expect, it } from 'vitest';
import { apisInputOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/api-view';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';

const placed = { key: 'orders.feature:4|Place an order', feature: 'features/orders/orders.feature', line: 4, scenario: 'Place an order' };
const unkeyed = { feature: 'features/orders/cancel.feature', line: 9, scenario: 'Cancel an order' };

describe('what the APIs screen reads in the model of the page', () => {
  it('reads the third parties, and each scenario under the key its run is filed by', () => {
    const apis = [{ system: 'payments', family: 'partner', endpoints: [] }];
    const input = apisInputOf({ apis, scenarios: [placed, unkeyed], execution: null } as unknown as ReportModel);

    expect(input.apis).toBe(apis);
    expect(input.scenarios.map((scenario) => scenario.key)).toEqual(['orders.feature:4|Place an order', 'cancel.feature|Cancel an order']);
  });

  it('reads the run of a scenario when the model has one, and how the scenario stands in it', () => {
    const run = { status: 'passed', consumedQueries: [] };
    const input = apisInputOf({ apis: [], scenarios: [placed], execution: { byScenario: { [placed.key]: run } } } as unknown as ReportModel);

    expect(input.standingOf(input.scenarios[0]!)).toBe('played');
    expect(input.runOf(input.scenarios[0]!)).toBe(run);
  });

  it('tells a scenario the run skipped from one it left out', () => {
    const input = apisInputOf({ apis: [], scenarios: [placed, unkeyed], execution: { byScenario: { [placed.key]: { status: 'skipped' } } } } as unknown as ReportModel);

    expect(input.scenarios.map(input.standingOf)).toEqual(['skipped', 'leftOut']);
  });

  it('reads an empty run for a scenario the run did not file, and no run without an execution', () => {
    const executed = apisInputOf({ apis: [], scenarios: [placed], execution: { byScenario: {} } } as unknown as ReportModel);
    const unexecuted = apisInputOf({ apis: [], scenarios: [placed], execution: null } as unknown as ReportModel);

    expect(executed.runOf(executed.scenarios[0]!)).toEqual({});
    expect([unexecuted.standingOf(unexecuted.scenarios[0]!), unexecuted.runOf(unexecuted.scenarios[0]!)]).toEqual(['noRun', undefined]);
  });

  it('names the stack that left a scenario out, and none after a run of a part chosen by hand, which left it out itself', () => {
    const onStack = (suitePlayed?: string) => apisInputOf({ apis: [], scenarios: [placed], execution: { byScenario: {}, stacks: ['mysql,kafka'], suitePlayed } } as unknown as ReportModel).leftOutOnStack;

    expect([onStack(), onStack('part')]).toEqual(['mysql + kafka', undefined]);
  });

  it('reads the answer of a recorded call, status and body, and none from a call without a recorded sample', () => {
    const input = apisInputOf({ apis: [], scenarios: [], execution: null } as unknown as ReportModel);
    const recorded = JSON.stringify({ method: 'GET', url: '/stock', responseStatus: 200, responseBody: '{"left":3}' });

    expect(input.responseOf({ system: 'stock', samples: [recorded] } as never)).not.toBeNull();
    expect(input.responseOf({ system: 'stock' } as never)).toBeNull();
  });
});
