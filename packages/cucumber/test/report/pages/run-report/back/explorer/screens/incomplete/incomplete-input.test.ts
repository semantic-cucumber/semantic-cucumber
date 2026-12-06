import { describe, expect, it } from 'vitest';
import { incompleteInputOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-list';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';

const incompleteness = { measuredWithRun: true, total: 2, complete: 1, semantic: 1, counts: {}, scenarios: [] };

const modelWith = (over: Partial<Record<string, unknown>>): ReportModel => ({ scenarios: [], incompleteness, ...over }) as unknown as ReportModel;

describe('what the incomplete screen reads in the model of the page', () => {
  it('names each scenario by its key, or by its feature file and its name when the model gives none', () => {
    const input = incompleteInputOf(
      modelWith({
        scenarios: [
          { key: 'orders.feature:4', feature: 'features/orders/orders.feature', line: 4, scenario: 'Place an order' },
          { feature: 'features/orders/cancel.feature', line: 9, scenario: 'Cancel an order' },
        ],
      }),
    );

    expect(input.scenarios.map((scenario) => scenario.key)).toEqual(['orders.feature:4', 'cancel.feature|Cancel an order']);
  });

  it('keeps the incompleteness of the model as it is', () => {
    expect(incompleteInputOf(modelWith({})).incompleteness).toBe(incompleteness);
  });

  it('reads the runs and the end of the run when the model has an execution', () => {
    const byScenario = { 'orders.feature:4': { status: 'passed' } };
    const input = incompleteInputOf(modelWith({ execution: { byScenario, summary: { endedAt: 1793347200000 } } }));

    expect(input.runs).toBe(byScenario);
    expect(input.runEndedAt).toBe(1793347200000);
  });

  it('reads no run and no end without an execution, nor an end the run did not write', () => {
    expect(incompleteInputOf(modelWith({}))).not.toHaveProperty('runs');
    expect(incompleteInputOf(modelWith({ execution: { byScenario: {}, summary: {} } }))).not.toHaveProperty('runEndedAt');
  });
});
