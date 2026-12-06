import { describe, expect, it } from 'vitest';

import { readReportModelFile } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { upgradedModelOf } from '../../packages/cucumber/src/report/pages/run-report/document/upgraded-model';
import { ScenarioHandle, shownOf } from './report-suite';

// A scenario of the frozen orders model whose Box draws its read of the catalog as a plain tile, without a mock.
const SCENARIO = 'A product the catalogue no longer sells cannot be ordered';
const MODEL = '../../packages/cucumber/test/report/invariants/models/demo-shop-orders.model.json';

function modelWhereTheScenario(status: 'passed' | 'failed'): ReturnType<typeof shownOf> {
  const model = upgradedModelOf(readReportModelFile(new URL(MODEL, import.meta.url).pathname)) as ReportModel;
  const key = model.scenarios.find((scenario) => scenario.scenario === SCENARIO)!.key;
  const byScenario = { ...model.execution!.byScenario, [key]: { ...model.execution!.byScenario[key]!, status } };
  return shownOf({ ...model, execution: { ...model.execution!, byScenario } } as ReportModel);
}

const scenarioOn = (model: ReturnType<typeof shownOf>) => new ScenarioHandle(null as never, SCENARIO, { report: model } as never);

describe('an expectation negated on a scenario', () => {
  it('holds of a scenario that passed and does not show it', () => {
    expect(scenarioOn(modelWhereTheScenario('passed'))).not.toShowInputTile('catalog:products', 'unmocked');
  });

  it('fails on a scenario that did not pass, whatever it shows: nothing could be judged on it', () => {
    expect(() => expect(scenarioOn(modelWhereTheScenario('failed'))).not.toShowInputTile('catalog:products', 'unmocked')).toThrow(/did not pass \(failed\)/);
  });

  it('fails as well when not negated', () => {
    expect(() => expect(scenarioOn(modelWhereTheScenario('failed'))).toShowInputTile('catalog:products', 'plain')).toThrow(/did not pass \(failed\)/);
  });

  it('keeps what « does not pass » says: a scenario that failed does not pass', () => {
    expect(scenarioOn(modelWhereTheScenario('failed'))).not.toPass();
    expect(() => expect(scenarioOn(modelWhereTheScenario('passed'))).not.toPass()).toThrow();
  });
});
