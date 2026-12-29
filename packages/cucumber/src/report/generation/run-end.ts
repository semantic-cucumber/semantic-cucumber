import * as path from 'node:path';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { CheckResult } from '../../model/check';
import { NO_STACK } from '../../configuration/project/run-timings';
import type { HistoryStack } from '../../configuration/project/run-filter';
import { recordRun, type RunNotKept } from '../../workspace/history/run-history';
import { gitRunner } from '../../workspace/history/git-run';
import { sourcesRevisionOf, suiteSourcesOf } from '../../workspace/history/sources-revision';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import { projectDeclaredIn } from '../../workspace/registry/identity/declared-project';
import { projectFolderOf } from '../../workspace/registry/project-name';
import { projectInPlace } from '../../workspace/registry/project-in-place';
import type { ScenarioRun } from '../../model/facts/run/execution';
import type { RunProvenance } from '../../model/facts/run/run-file';
import { frozenModelOf, playedBy, writeFrozenFacts, suiteFolderOf } from '../../model/facts/run/frozen-model';
import { interruptionOf, playedPartOfTheSuite, playedScenariosOf, type Interruption, type PlayedScenarios } from '../../model/judgements/project/run/played-scenarios';
import type { ReportModel } from '../../model/judgements/project/model';
import type { RouteReading } from '../../model/judgements/project/route-reading';

/**
 * Where the run's point joins the history. `run` knows it from its arguments and its stack, and says it; the project's
 * own command knows neither, so the point goes on the curve without a stack unless the run played part of the suite.
 */
export type RunHistory = { readonly kind: 'decided'; readonly stack: HistoryStack | undefined } | { readonly kind: 'fromPlayed' };

export interface RunEnd {
  readonly cwd: string;
  readonly root: string;
  readonly project: string;
  readonly runFile: string;
  readonly analysis: CheckResult;
  readonly runs: readonly ScenarioRun[];
  readonly provenance: RunProvenance;
  readonly routes?: RouteReading;
  readonly replayAssets?: Adapters.ReplayAssets;
  readonly history: RunHistory;
  /** Under `run` writing where the suite's model lives: a run Cucumber stopped before some scenarios keeps that model. */
  readonly keepsTheSuiteModelIfInterrupted?: boolean;
  /** Where its model is frozen: beside the run file, unless the run kept the suite's model there. */
  readonly modelFolder?: string;
}

export interface EndedRun {
  /** Absent when the run kept the suite's model where it lies. */
  readonly modelFile?: string;
  readonly model: ReportModel;
  readonly played?: PlayedScenarios;
  /** Set when Cucumber stopped the run before some scenarios: no point joins the history. */
  readonly interrupted?: Interruption;
  /** Set when the run played part of the suite and the history was left as it was. */
  readonly leftOutOfHistory?: PlayedScenarios;
  /** Set when the run was to join the history and does not. */
  readonly remark?: RunNotKept;
}

/** The one end of a run, whoever started it: the frozen model, then the history point of a run comparable to others. */
export function endRun(end: RunEnd): EndedRun {
  const { facts: frozen, model } = frozenModelOf({ project: end.project, shownName: projectDeclaredIn(projectFolderOf(path.resolve(end.cwd, end.root), end.cwd))?.name }, end.analysis, end.runs, end.routes, end.replayAssets);
  const base = resolveIntegrationBase(path.resolve(end.cwd, end.root));
  const revision = sourcesRevisionOf(gitRunner(end.cwd), suiteSourcesOf({ root: base, project: end.cwd }));
  const facts = { ...playedBy(end.provenance, frozen), suiteFolder: suiteFolderOf(end.cwd, base), ...(revision === undefined ? {} : { revision }) };
  const interrupted = interruptionOf(model);
  // Like a run of part of the suite, an interrupted run leaves the model of the suite where `run` keeps it.
  const destination = interrupted !== undefined && end.keepsTheSuiteModelIfInterrupted === true ? undefined : writeFrozenFacts(end.modelFolder ?? path.dirname(end.runFile), end.project, facts);
  const played = playedScenariosOf(model);
  const playedPart = playedPartOfTheSuite(model);
  const stack = interrupted === undefined ? stackOfThePoint(end.history, played !== undefined && !playedPart) : undefined;
  let remark: RunNotKept | undefined;
  if (stack !== undefined) {
    const project = projectInPlace({ cwd: end.cwd, root: end.root, rootGiven: true });
    if (project !== undefined && destination !== undefined) remark = recordRun({ project, model, stack: stack.label, ...(stack.tags !== undefined ? { stackTags: stack.tags } : {}), files: { model: destination, run: end.runFile } });
  }
  const leftOut = interrupted === undefined && end.history.kind === 'fromPlayed' && played !== undefined && playedPart ? played : undefined;
  return {
    ...(destination !== undefined ? { modelFile: destination } : {}),
    model,
    ...(interrupted !== undefined ? { interrupted } : {}),
    ...(played !== undefined ? { played } : {}),
    ...(leftOut !== undefined ? { leftOutOfHistory: leftOut } : {}),
    ...(remark === undefined ? {} : { remark }),
  };
}

function stackOfThePoint(history: RunHistory, playedTheWholeSuite: boolean): HistoryStack | undefined {
  if (history.kind === 'decided') return history.stack;
  return playedTheWholeSuite ? { label: NO_STACK } : undefined;
}
