import { CONFIGURATION_FILE } from '../../configuration/project/schema/configuration-file';
import * as path from 'node:path';
import type { SourcesRevision } from '../../model/facts/run/frozen-model';
import { ciBranch } from './ci-environment';
import type { GitRun } from './git-run';
import { commitCheckedOut } from './run-history';

/** The commit checked out and whether git sees a change in these sources; unknown outside a repository. */
export function sourcesRevisionOf(git: GitRun, sources: readonly string[], env: NodeJS.ProcessEnv = process.env): SourcesRevision | undefined {
  const { commit, branch, subject } = commitCheckedOut(git);
  if (commit === null) return undefined;
  const status = git(['status', '--porcelain', '--', ...sources]);
  return { commit, branch: branch ?? ciBranch(env) ?? null, ...(subject === undefined ? {} : { subject }), dirty: status === null || status.trim() !== '' };
}

/** What the report of a suite is built from: its folder, the configuration of the project, the inventory of its routes. */
export function suiteSourcesOf(suite: { readonly root: string; readonly project: string; readonly httpRoutes?: string }): string[] {
  return [suite.root, path.join(suite.project, CONFIGURATION_FILE), ...(suite.httpRoutes === undefined ? [] : [suite.httpRoutes])];
}

/** The sources are as the run read them: the same commit, and no change in them seen at the run nor now. */
export function sourcesUnchangedSince(atTheRun: SourcesRevision | undefined, now: SourcesRevision | undefined): boolean {
  return atTheRun !== undefined && now !== undefined && atTheRun.commit === now.commit && !atTheRun.dirty && !now.dirty;
}
