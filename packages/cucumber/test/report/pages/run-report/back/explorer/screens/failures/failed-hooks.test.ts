import { describe, expect, it } from 'vitest';
import { buildReportModel } from '../../../../../../../../src/model/judgements/project/model';
import type { ScenarioRun } from '../../../../../../../../src/model/facts/run/execution';
import type { CheckResult } from '../../../../../../../../src/model/check';
import { failuresScreenOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/failures/failures-view';

const SCENARIO = { scenario: 'Cancel an order', line: 3, feature: 'orders/cancel.feature', key: 'orders/cancel.feature:3|Cancel an order', actions: [], actors: [], outcomes: [], entities: [], actorSettings: [], resourceScope: [], resourceScopeExplicit: false, writes: [], dependencies: [] };
const analysis = { models: [SCENARIO], actions: [], events: [], families: [], actorKinds: {}, orphanDomains: [], unmatched: [], featureFiles: 1, stepFiles: 1 } as unknown as CheckResult;

function rowOf(run: Partial<ScenarioRun>) {
  const runs = [{ feature: SCENARIO.feature, scenario: SCENARIO.scenario, line: 3, status: 'failed', durationMs: 1, ...run }] as ScenarioRun[];
  return failuresScreenOf(buildReportModel(analysis, { runs }))?.groups[0]?.rows[0];
}

describe('what stopped a scenario, in the Failures view', () => {
  it.each([
    ['before', 'failures.hook.before'],
    ['after', 'failures.hook.after'],
  ] as const)('is the hook that failed %s its steps, with its message', (kind, key) => {
    const row = rowOf({ steps: [{ text: 'an order', status: 'skipped' }], failedHooks: [{ kind, message: 'stopped on purpose' }] });

    expect(row).toMatchObject({ step: { key }, message: 'stopped on purpose', status: null });
  });

  it('is the step, when a hook failed too: the hook after it often fails for the same reason', () => {
    const row = rowOf({ steps: [{ text: 'an order', status: 'failed', message: 'no order' }], failedHooks: [{ kind: 'after', message: 'nothing to clean' }] });

    expect(row).toMatchObject({ step: 'an order', message: 'no order' });
  });

  it('is unknown in a run that kept no hook, as those written before 1.0', () => {
    expect(rowOf({ steps: [{ text: 'an order', status: 'skipped' }] })).toMatchObject({ step: null, message: null });
  });
});
