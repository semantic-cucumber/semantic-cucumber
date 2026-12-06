import path from 'node:path';
import { isFlagSet } from '../../configuration/project/environment-flag';
import type { SnapshotSource } from './trends/project-snapshot';

/** Where a CI run keeps its store: beside its reports, which the job keeps as an artifact. */
const CI_STORE_FOLDER = 'store';

export function runsUnderCi(env: NodeJS.ProcessEnv): boolean {
  return isFlagSet(env.CI);
}

export function ciStoreOf(reports: string): string {
  return path.join(reports, CI_STORE_FOLDER);
}

/** The job that ran: run measures of one job compare with each other only. */
export function ciSource(env: NodeJS.ProcessEnv): SnapshotSource {
  return { kind: 'ci', name: nonEmpty(env.CI_JOB_NAME) ?? nonEmpty(env.GITHUB_JOB) ?? 'ci' };
}

/** The branch a CI built, which git cannot tell: GitLab and GitHub check the commit out on a detached HEAD. */
export function ciBranch(env: NodeJS.ProcessEnv): string | undefined {
  return nonEmpty(env.CI_COMMIT_REF_NAME) ?? nonEmpty(env.GITHUB_HEAD_REF) ?? nonEmpty(env.GITHUB_REF_NAME);
}

/** A repository's URL without the credentials a CI clone carries (`https://gitlab-ci-token:<token>@…`). */
export function withoutCredentials(url: string): string {
  return url.replace(/^(https?:\/\/)[^@/]*@/, '$1');
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}
