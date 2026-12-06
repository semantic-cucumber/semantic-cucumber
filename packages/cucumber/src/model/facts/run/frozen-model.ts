import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ReplayAssets } from '@semantic-cucumber/system';
import type { CheckResult } from '../../check';
import { LIBRARY_VERSION } from '../../../support/library-version';
import type { ScenarioRun } from './execution';
import { buildReportModel, type ReportAnalysis, type ReportModel } from '../../judgements/project/model';
import { withEveryScenario } from '../../judgements/project/migration/scenarios-of-one-act';
import type { RouteReading } from '../../judgements/project/route-reading';
import { isRunFile, runFileOf, runsAsShared, runsOf, type RunFile } from './run-file';

const FACTS_FORMAT = 2;

/**
 * What a run froze: its facts, never what the report judges of them, so that a rule corrected in a later version
 * judges every run kept. A model frozen before had no `format`: it was the report's model itself.
 */
export interface FrozenFacts {
  readonly format: typeof FACTS_FORMAT;
  readonly libraryVersion: string;
  readonly project: string;
  readonly http?: RouteReading;
  readonly analysis: ReportAnalysis;
  /** Absent for a service written before any run of it (`model`): its report has no execution. */
  readonly run?: RunFile;
  /** The sources the run read, as git kept them; absent outside a repository. */
  readonly revision?: SourcesRevision;
}

/** The commit checked out when the run ended, and whether git saw no change in the sources the run read. */
export interface SourcesRevision {
  readonly commit: string;
  readonly clean: boolean;
}

/** The revision a model file keeps of the sources its run read; none for a model frozen without it. */
export function revisionOfFrozen(frozen: unknown): SourcesRevision | undefined {
  return isFrozenFacts(frozen) ? frozen.revision : undefined;
}

/**
 * The frozen model's file name for a project. A scoped package name (`@scope/name`) holds a `/`
 * that would point into a folder nobody created: the name is flattened to one file.
 */
export function modelFileName(project: string): string {
  return `${project.replace(/^@/, '').replace(/[^A-Za-z0-9._-]+/g, '-')}.model.json`;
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
  replayAssets?: ReplayAssets,
): { readonly destination: string; readonly model: ReportModel } {
  const frozen = frozenModelOf(project, analysis, runs, http, replayAssets);
  return { destination: writeFrozenFacts(directory, project, frozen.facts), model: frozen.model };
}

/** The facts a model file would keep of a run, and the model they give, before anything is written. */
export function frozenModelOf(project: string, analysis: CheckResult, runs: readonly ScenarioRun[], http?: RouteReading, replayAssets?: ReplayAssets): { readonly facts: FrozenFacts; readonly model: ReportModel } {
  const facts = frozenFactsOf(project, analysis, runs, http, replayAssets);
  return { facts, model: buildReportModel(facts.analysis, { http, runs: runsAsShared(runs), project, replayAssets }) };
}

/** Writes the facts of a model file in a folder. */
export function writeFrozenFacts(directory: string, project: string, facts: FrozenFacts): string {
  const destination = path.resolve(directory, modelFileName(project));
  // Compact, as the run file it holds: replay snapshots are deep trees that indentation more than doubles.
  fs.writeFileSync(destination, JSON.stringify(facts));
  return destination;
}

/** The facts a model file keeps of a project and of its run, when it ran. */
export function frozenFactsOf(project: string, analysis: CheckResult, runs?: readonly ScenarioRun[], http?: RouteReading, replayAssets?: ReplayAssets): FrozenFacts {
  const { editor: _editor, ...reportAnalysis } = analysis;
  return {
    format: FACTS_FORMAT,
    libraryVersion: LIBRARY_VERSION,
    project,
    ...(http === undefined ? {} : { http }),
    analysis: reportAnalysis,
    ...(runs === undefined ? {} : { run: runFileOf(runs, replayAssets) }),
  };
}

/** The report's model of a frozen file: built from its facts, or as written by a version that froze the model itself. */
export function reportModelOf(frozen: unknown): unknown {
  if (!isFrozenFacts(frozen)) return typeof frozen === 'object' && frozen !== null ? withEveryScenario(frozen) : frozen;
  const runs = frozen.run === undefined ? undefined : [...runsOf(frozen.run)];
  return buildReportModel(frozen.analysis, { http: frozen.http, runs, project: frozen.project, replayAssets: frozen.run?.assets });
}

/** The report's model of a model file, whichever version froze it. */
export function readReportModelFile(file: string): ReportModel {
  return reportModelOf(JSON.parse(fs.readFileSync(file, 'utf8'))) as ReportModel;
}

export function isFrozenFacts(value: unknown): value is FrozenFacts {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<FrozenFacts>;
  return candidate.format === FACTS_FORMAT && typeof candidate.analysis === 'object' && (candidate.run === undefined || isRunFile(candidate.run));
}
