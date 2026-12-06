import { describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import { homeViewOf } from '../../../src/report/pages/run-report/back/home/home-view';
import { upgradedModelOf } from '../../../src/report/pages/run-report/document/upgraded-model';
import { failuresScreenOf, offersFailuresView } from '../../../src/report/pages/run-report/back/explorer/screens/failures/failures-view';
import type { ReportModel } from '../../../src/model/judgements/project/model';
import { playedBenchModels, withScenarioStatus, type BenchModel } from './bench-models';

// A run fails on a step that failed, was undefined or ambiguous, and in strict mode on one to do, as Cucumber's exit code does.
const STATUSES_FAILING_THE_RUN: readonly ScenarioRun['status'][] = ['failed', 'ambiguous', 'undefined', 'pending'];
const failsTheRun = (run: ScenarioRun) => (run.status === 'pending' ? run.notStrict !== true : STATUSES_FAILING_THE_RUN.includes(run.status));

const ON_ONE_STACK = playedBenchModels().filter(({ runs }) => runs.every((run) => run.stack === undefined));

function lastRunOf(model: ReportModel) {
  const gauge = homeViewOf(upgradedModelOf(model)).header.gauges.find((shown) => shown.kind === 'lastRun');
  return (gauge as { run: { failing: boolean; opens: { href: string } | null } | null }).run!;
}

function rowsOf(model: ReportModel): number {
  return (failuresScreenOf(model)?.groups ?? []).reduce((sum, group) => sum + group.rows.length, 0);
}

function scenariosFailingTheRun(bench: BenchModel): number {
  return new Set(bench.runs.filter(failsTheRun).map((run) => `${run.feature}:${run.line}`)).size;
}

describe('a run that fails, as the home and the Failures view tell it', () => {
  describe.each(ON_ONE_STACK.map((bench) => ({ name: bench.name, bench })))('on $name', ({ bench }) => {
    const played = bench.runs.find((run) => run.status === 'passed')!;

    it.each(STATUSES_FAILING_THE_RUN.map((status) => ({ status })))('leads from the home to every scenario that fails the run, one ending $status among them', ({ status }) => {
      const changed = withScenarioStatus(bench, played, status);
      const lastRun = lastRunOf(changed.model);

      expect(lastRun.failing).toBe(true);
      expect(lastRun.opens).not.toBeNull();
      expect(offersFailuresView(changed.model.execution)).toBe(true);
      expect(rowsOf(changed.model)).toBe(scenariosFailingTheRun(changed));
      expect(lastRun.opens!.href).toContain(scenariosFailingTheRun(changed) === 1 ? 'explore=scenario' : 'explore=failures');
    });
  });
});
