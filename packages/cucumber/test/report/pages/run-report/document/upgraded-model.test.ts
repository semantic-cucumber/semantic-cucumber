import { describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../src/model/judgements/project/model';
import { upgradedModelOf } from '../../../../../src/report/pages/run-report/document/upgraded-model';

const frozen = (questions: readonly unknown[]): ReportModel =>
  ({ execution: null, actions: [], rawRequests: [], synthesis: { onlyNominal: 0, questions } }) as unknown as ReportModel;

describe('a model frozen by an older version, as the page reads it', () => {
  // The question of a reaction is now asked through its dependency, which an older model does not name.
  it('drops the question an older model asked about a reaction never put down, and keeps the others', () => {
    const dependency = { action: 'Cancel an order', kind: 'dependency', system: 'payments', family: 'partner' };

    const upgraded = upgradedModelOf(frozen([{ action: 'Mail the customer', kind: 'event', caseKind: 'inputDown' }, dependency]));

    expect(upgraded.synthesis.questions).toEqual([dependency]);
  });
});

describe('the scenarios of a model the report judged before the suite kept them all', () => {
  const oneAct = { key: 'orders.feature:1|cancel', feature: 'features/orders.feature', scenario: 'cancel', actions: [], inputs: [] };
  const severalWhen = { key: 'orders.feature:9|cancel twice', feature: 'features/orders.feature', scenario: 'cancel twice', actions: [], inputs: [] };
  const judged = (more: object): ReportModel => ({ ...frozen([]), ...more }) as unknown as ReportModel;

  it('takes back among the scenarios of the suite those it had set apart for their several When', () => {
    const upgraded = upgradedModelOf(judged({ scenarios: [oneAct], scenariosOfSeveralActs: [{ ...severalWhen, playedActs: ['a', 'b'] }] }));

    expect([upgraded.scenarios.map(({ key }) => key), upgraded.scenariosWithOneAct.map(({ key }) => key)]).toEqual([
      [oneAct.key, severalWhen.key],
      [oneAct.key],
    ]);
  });

  it('takes every scenario of a model judged before any was set apart for one act', () => {
    const upgraded = upgradedModelOf(judged({ scenarios: [oneAct, severalWhen] }));

    expect(upgraded.scenariosWithOneAct.map(({ key }) => key)).toEqual([oneAct.key, severalWhen.key]);
  });
});
