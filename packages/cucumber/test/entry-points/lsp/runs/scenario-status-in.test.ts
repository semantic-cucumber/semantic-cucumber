import { describe, expect, it } from 'vitest';
import { scenarioStatusIn, type FoundRun } from '../../../../src/entry-points/lsp/runs/run-models';

const found = (variantStatus: string): FoundRun =>
  ({
    scenario: { feature: 'features/order/orders.feature', line: 6, key: 'lists', scenario: 'A customer lists their orders' },
    execution: { status: 'passed' },
    model: { scenarios: [], execution: { byScenario: { lists: { status: 'passed' }, 'lists-via': { status: variantStatus } }, variants: { lists: [{ way: 'the cart', key: 'lists-via', status: variantStatus }] } } },
    modified: 0,
  }) as unknown as FoundRun;

describe('the status the editor gives a scenario, for its badge and its search', () => {
  it('fails a scenario passed by default whose other way failed, as the report lists it', () => {
    expect([scenarioStatusIn(found('passed')), scenarioStatusIn(found('failed'))]).toEqual(['passed', 'failed']);
  });

  it('gives none to a scenario no run played', () => {
    expect(scenarioStatusIn({ ...found('failed'), execution: undefined })).toBeUndefined();
  });
});
