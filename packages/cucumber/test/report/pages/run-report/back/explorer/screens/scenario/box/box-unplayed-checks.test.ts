import { describe, expect, it } from 'vitest';
import { boxContextOf, runOfScenario, type BoxModel } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-reading';
import { boxStageOf, type BoxScenario, type BoxStage } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import { boxSceneScreenOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-scene-screen';
import { runKeyOf } from '../../../../../../../../../src/vocabulary/scenario-identity';
import type { ReportModel } from '../../../../../../../../../src/model/judgements/project/model';
import { FAILING_BEFORE_ITS_ABSENCE, oneScenarioFailingBeforeItsAbsence, playedBenchModels } from '../../../../../../../invariants/bench-models';

function boxStageIn(model: ReportModel, scenario: ReportModel['scenarios'][number]): BoxStage {
  const box = scenario as unknown as BoxScenario;
  const read: BoxModel = { ...model, project: model.project ?? undefined };
  return boxStageOf(box, runOfScenario(box, read), boxContextOf(read, read, true));
}

const LABELS = { readableLabel: (text: string) => text, pageLabel: (route: string) => route, statusSaid: (status: string) => status, typeSaid: (family: string) => family, effectLabelSaid: (label: string) => label, say: () => '' };

describe('the Box of a scenario that stopped before the steps checking its outputs', () => {
  const { model } = oneScenarioFailingBeforeItsAbsence();
  const scenario = model.scenarios.find((each) => each.scenario === FAILING_BEFORE_ITS_ABSENCE)!;
  const stage = boxStageIn(model, scenario);
  const outputOn = (system: string) => stage.outputs.find((tile) => tile.system === system);

  it('does not say verified an absence whose step was skipped', () => {
    expect(outputOn('inventory:reservations')).toMatchObject({ kind: 'absence', check: 'unplayed' });
  });

  it('words such an absence as not verified, its step not run', () => {
    const scene = boxSceneScreenOf(stage, runOfScenario(scenario as unknown as BoxScenario, { ...model, project: model.project ?? undefined }), 'failed', true, {}, LABELS);

    expect(scene.outputs.find((tile) => tile.system === 'inventory:reservations')).toMatchObject({ kind: 'absence', state: { key: 'box.absenceUnplayed' } });
  });

  it('draws apart a written row and an emitted event whose checking steps were skipped', () => {
    expect(outputOn('db:orders')).toMatchObject({ kind: 'tile', state: 'unplayed', label: { key: 'box.producedUnplayed' } });
    expect(outputOn('bus:orders')).toMatchObject({ kind: 'tile', state: 'unplayed', label: { key: 'box.producedUnplayed' } });
  });
});

describe('the Box of a scenario whose step checking a produced output failed', () => {
  const { model } = oneScenarioFailingBeforeItsAbsence();
  const scenario = model.scenarios.find((each) => each.scenario === FAILING_BEFORE_ITS_ABSENCE)!;
  const run = model.execution!.byScenario[runKeyOf(scenario)]!;
  const failingOnTheRow = {
    ...model,
    execution: {
      ...model.execution!,
      byScenario: {
        ...model.execution!.byScenario,
        [runKeyOf(scenario)]: { ...run, steps: (run.steps ?? []).map((step) => ({ ...step, status: step.text.startsWith('the order "o-2" is now') ? 'failed' : step.status === 'failed' ? 'passed' : step.status })) },
      },
    },
  } as ReportModel;

  it('says the output produced, its check failed', () => {
    expect(boxStageIn(failingOnTheRow, scenario).outputs.find((tile) => tile.system === 'db:orders')).toMatchObject({ kind: 'tile', state: 'failed', label: { key: 'box.producedCheckFailed' } });
  });
});

describe('the Box of a scenario that passed', () => {
  const passed = playedBenchModels().flatMap(({ model }) =>
    model.scenarios.filter((scenario) => model.execution?.byScenario[runKeyOf(scenario)]?.status === 'passed').map((scenario) => ({ scenario: scenario.scenario, stage: boxStageIn(model, scenario) })),
  );

  it('says every absence verified and no output left unchecked by a step not run, on every model of the bench', () => {
    const doubted = passed.flatMap(({ scenario, stage }) =>
      stage.outputs.filter((tile) => (tile.kind === 'absence' ? tile.check !== 'verified' : tile.state === 'unplayed')).map((tile) => `${scenario} (${tile.system})`),
    );

    expect(passed.some(({ stage }) => stage.outputs.some((tile) => tile.kind === 'absence'))).toBe(true);
    expect(doubted).toEqual([]);
  });
});
