import { modelFileName } from '../../../configuration/project/reports-layout';
import { parsedJson } from '../../../support/failures/refused-input';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { CheckResult } from '../../check';
import { posixPath } from '../../../support/posix-path';
import { LIBRARY_VERSION } from '../../../support/library-version';
import type { ScenarioRun } from './execution';
import { buildReportModel, type AnalysisFacts, type ReportModel } from '../../judgements/project/model';
import { withEveryScenario } from '../../judgements/project/migration/scenarios-of-one-act';
import type { RouteReading } from '../../judgements/project/route-reading';
import { factsIn, persistedModelOf } from './persisted-model';
import { runFileOf, runsAsShared, runsOf, withProvenance, type RunFile, type RunProvenance } from './run-file';

/**
 * What a run froze: its facts, never what the report judges of them, so that a rule corrected in a later version
 * judges every run kept. A model frozen before had no `format`: it was the report's model itself.
 */
export interface FrozenFacts {
  readonly libraryVersion: string;
  readonly project: string;
  /** The name the project chose to be shown under, when it declares one. */
  readonly projectName?: string;
  /** The suite's folder from the project's root; absent when whoever froze the facts did not tell it. */
  readonly suiteFolder?: string;
  readonly http?: RouteReading;
  readonly analysis: AnalysisFacts;
  /** Absent for a service written before any run of it (`model`): its report has no execution. */
  readonly run?: RunFile;
  /** The sources the run read, as git kept them; absent outside a repository. */
  readonly revision?: SourcesRevision;
}

/** The commit checked out when the run ended. */
export interface SourcesRevision {
  readonly commit: string;
  /** None on a detached HEAD the CI names no branch for, and in a file written before it was kept. */
  readonly branch: string | null;
  readonly subject?: string;
  /** Whether git saw a change in the sources the run read, and in them only. */
  readonly dirty: boolean;
}

/**
 * Writes `<project>.model.json` beside the run file. The same file whichever way the suite ran —
 * `semantic-cucumber run` or the project's own `cucumber-js` with the formatter. It carries the assets
 * its replays show: the store, the server and a static site render from it alone.
 */
export function writeFrozenModel(
  directory: string,
  project: string,
  analysis: CheckResult,
  runs: readonly ScenarioRun[],
  http?: RouteReading,
  replayAssets?: Adapters.ReplayAssets,
): { readonly destination: string; readonly model: ReportModel } {
  const frozen = frozenModelOf({ project }, analysis, runs, http, replayAssets);
  return { destination: writeFrozenFacts(directory, project, frozen.facts), model: frozen.model };
}

/** `shownName`, the one the project chose, when it chose one. */
export interface ProjectNames {
  readonly project: string;
  readonly shownName?: string;
}

/** The facts a model file would keep of a run, and the model they give, before anything is written. */
export function frozenModelOf({ project, shownName }: ProjectNames, analysis: CheckResult, runs: readonly ScenarioRun[], http?: RouteReading, replayAssets?: Adapters.ReplayAssets): { readonly facts: FrozenFacts; readonly model: ReportModel } {
  const facts = shownAs(shownName, frozenFactsOf(project, analysis, runs, http, replayAssets));
  return { facts, model: buildReportModel(facts.analysis, { http, runs: runsAsShared(runs), project, shownName, replayAssets }) };
}

/** Writes the facts of a model file in a folder. */
export function writeFrozenFacts(directory: string, project: string, facts: FrozenFacts): string {
  const destination = path.resolve(directory, modelFileName(project));
  // Compact, as the run file it holds: replay snapshots are deep trees that indentation more than doubles.
  fs.writeFileSync(destination, JSON.stringify(persistedModelOf(facts)));
  return destination;
}

/** The facts a model file keeps of a project and of its run, when it ran. */
export function frozenFactsOf(project: string, analysis: CheckResult, runs?: readonly ScenarioRun[], http?: RouteReading, replayAssets?: Adapters.ReplayAssets): FrozenFacts {
  return {
    libraryVersion: LIBRARY_VERSION,
    project,
    ...(http === undefined ? {} : { http }),
    analysis: analysisFactsOf(analysis),
    ...(runs === undefined ? {} : { run: runFileOf(runs, replayAssets) }),
  };
}

/** The facts told what played their run, as its run file says it: the version that freezes them may be another. */
export function playedBy(provenance: RunProvenance, facts: FrozenFacts): FrozenFacts {
  return facts.run === undefined ? facts : { ...facts, run: withProvenance(facts.run, provenance) };
}

export function shownAs(projectName: string | undefined, facts: FrozenFacts): FrozenFacts {
  return projectName === undefined ? facts : { ...facts, projectName };
}

/** What the report reads of the analysis, and nothing else: each field a file keeps is a promise to the next versions. */
function analysisFactsOf({ featureFiles, models, actions, events, families, actorKinds, apis, pages, orphanDomains, unmatched }: CheckResult): AnalysisFacts {
  return { featureFiles, models, actions, events, families, actorKinds, ...(apis === undefined ? {} : { apis }), ...(pages === undefined ? {} : { pages }), orphanDomains, unmatched };
}

/** What `file` holds: the report's model, and the sources its run read when it tells them. */
export interface FrozenReport {
  readonly model: unknown;
  readonly revision?: SourcesRevision;
}

/** The report's model of what `file` holds: built from its facts, or as written by a version that froze the model itself. */
export function frozenReportOf(written: unknown, file: string): FrozenReport {
  const facts = factsIn(written, file);
  if (facts === undefined) return { model: typeof written === 'object' && written !== null ? withEveryScenario(written) : written };
  return { model: modelOfFacts(facts), ...(facts.revision === undefined ? {} : { revision: facts.revision }) };
}

/** Empty at the project's root, and for a suite outside of it, whose features have no path from there. */
export function suiteFolderOf(project: string, suite: string): string {
  const folder = posixPath(path.relative(path.resolve(project), path.resolve(suite)));
  return folder.startsWith('..') || path.isAbsolute(folder) ? '' : folder;
}

export function modelOfFacts(facts: FrozenFacts): ReportModel {
  const runs = facts.run === undefined ? undefined : [...runsOf(facts.run)];
  return buildReportModel(facts.analysis, { http: facts.http, runs, project: facts.project, shownName: facts.projectName, replayAssets: facts.run?.assets });
}

export function reportModelOf(written: unknown, file: string): unknown {
  return frozenReportOf(written, file).model;
}

/** The report's model of a model file, whichever version froze it. */
export function readReportModelFile(file: string): ReportModel {
  return reportModelOf(parsedJson(fs.readFileSync(file, 'utf8'), file), file) as ReportModel;
}
