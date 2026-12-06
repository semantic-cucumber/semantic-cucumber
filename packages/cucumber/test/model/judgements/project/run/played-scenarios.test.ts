import { describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import { interruptionOf, playedPartOfTheSuite, playedScenariosOf, playedTheWholeSuite } from '../../../../../src/model/judgements/project/run/played-scenarios';
import { oneAct, passedRunOf, severalWhenSuite, twoActs } from './several-when-suite';

const modelPlaying = (played: readonly ScenarioModel[], suitePlayed?: ScenarioRun['suitePlayed']) =>
  buildReportModel(severalWhenSuite, { runs: played.map(passedRunOf).map((run) => (suitePlayed === undefined ? run : { ...run, suitePlayed })) });

describe('playedScenariosOf — a suite holding a scenario with several When', () => {
  it('counts every scenario of the suite when the run played them all', () => {
    expect(playedScenariosOf(modelPlaying([oneAct, twoActs]))).toEqual({ played: 2, total: 2 });
  });

  it('counts the scenarios played when the run left out the scenario with several When', () => {
    expect(playedScenariosOf(modelPlaying([oneAct]))).toEqual({ played: 1, total: 2 });
  });

  it('counts the scenario with several When when it is the only one played', () => {
    expect(playedScenariosOf(modelPlaying([twoActs]))).toEqual({ played: 1, total: 2 });
  });
});

describe('whether the run of a model played part of the suite', () => {
  it('is what the run says: a part chosen by hand, or the share of a stack narrower than the default one', () => {
    expect(playedPartOfTheSuite(modelPlaying([oneAct], 'part'))).toBe(true);
    expect(playedPartOfTheSuite(modelPlaying([oneAct, twoActs], 'narrowerStack'))).toBe(true);
  });

  it('is not, for a run that says it played the whole suite, though the analysis knows scenarios it did not play', () => {
    expect(playedPartOfTheSuite(modelPlaying([oneAct], 'whole'))).toBe(false);
  });

  it('is not, for a run that says nothing of itself, nor without a run', () => {
    expect(playedPartOfTheSuite(modelPlaying([oneAct]))).toBe(false);
    expect(playedPartOfTheSuite(buildReportModel(severalWhenSuite))).toBe(false);
  });
});

const interruptedAfter = (started: number, suitePlayed: ScenarioRun['suitePlayed'] = 'whole') =>
  buildReportModel(severalWhenSuite, {
    runs: [oneAct, twoActs].map(passedRunOf).map((run, index) => (index < started ? { ...run, suitePlayed } : { ...run, suitePlayed, status: 'skipped' as const, durationMs: 0, notStarted: true as const })),
  });

describe('whether Cucumber stopped the run of a model before some scenarios', () => {
  it('counts the scenarios it started among those of the run, when it stopped before one', () => {
    expect(interruptionOf(interruptedAfter(1))).toEqual({ started: 1, total: 2 });
  });

  it('is not, when it started every scenario, whatever they did', () => {
    expect(interruptionOf(modelPlaying([oneAct, twoActs], 'whole'))).toBeUndefined();
    expect(interruptionOf(buildReportModel(severalWhenSuite))).toBeUndefined();
  });
});

describe('whether the run of a model played the whole suite, to stand for it', () => {
  it('is a run that says it played the whole suite and that Cucumber did not stop', () => {
    expect(playedTheWholeSuite(modelPlaying([oneAct, twoActs], 'whole'))).toBe(true);
  });

  it('is not a run of part of the suite, nor a run Cucumber stopped before some scenarios', () => {
    expect(playedTheWholeSuite(modelPlaying([oneAct], 'part'))).toBe(false);
    expect(playedTheWholeSuite(interruptedAfter(1))).toBe(false);
  });
});
