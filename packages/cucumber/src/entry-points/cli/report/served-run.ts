import path from 'node:path';
import { readGlance } from '../../../model/judgements/project/project-glance';
import { RunRepository, type ShownRuns } from '../../../workspace/history/run-repository';
import type { ProjectStore } from '../../../workspace/history/project-store';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';
import type { ReferenceRun } from '../check/report-lines';

/** The run the server's page of a launched project shows, read as its hub reads it: by the launch's name and path. */
export function servedRunOfLaunch(launch: ProjectLaunch, store: ProjectStore | undefined, playedAtOf: (at: Date) => string): ReferenceRun | undefined {
  const shown = RunRepository.ofClone({ name: launch.name, path: launch.path }, launch.runFile, store).reference();
  return servedRunOf(shown, launch.runFile, playedAtOf);
}

/**
 * The run a served page shows, when it is not the one the clone's run file holds: the last complete run, read from its
 * model as the page's home reads it, and the partial run played since. None when the page shows the clone's own run.
 */
export function servedRunOf(runs: ShownRuns, cloneRunFile: string, playedAtOf: (at: Date) => string): ReferenceRun | undefined {
  const { complete, partial } = runs;
  if (complete === undefined) return undefined;
  if (partial === undefined && complete.run !== undefined && path.resolve(complete.run) === path.resolve(cloneRunFile)) return undefined;
  const run = readGlance(complete)?.run;
  if (run === undefined) return undefined;
  const since = partial === undefined ? {} : { partialSince: { played: partial.played.played, total: partial.played.total, playedAt: playedAtOf(partial.at) } };
  return { playedAt: playedAtOf(run.at), passed: run.passed, total: run.total, ...since };
}
