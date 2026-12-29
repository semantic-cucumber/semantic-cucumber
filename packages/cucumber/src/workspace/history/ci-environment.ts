import { CI_STORE_FOLDER } from '../../configuration/project/reports-layout';
import path from 'node:path';
import { isFlagSet } from '../../configuration/project/environment-flag';
import type { Measurer } from './trends/project-snapshot';

export function runsUnderCi(env: NodeJS.ProcessEnv): boolean {
  return isFlagSet(env.CI);
}

/** Beside the reports, which the job keeps as an artifact. */
export function ciStoreOf(reports: string): string {
  return path.join(reports, CI_STORE_FOLDER);
}

/** The job that ran: run measures of one job compare with each other only. */
export function ciMeasurer(env: NodeJS.ProcessEnv): Measurer {
  return { kind: 'ci', id: nonEmpty(env.CI_JOB_NAME) ?? nonEmpty(env.GITHUB_JOB) ?? 'ci' };
}

/** The branch a CI built, which git cannot tell: GitLab and GitHub check the commit out on a detached HEAD. */
export function ciBranch(env: NodeJS.ProcessEnv): string | undefined {
  return nonEmpty(env.CI_COMMIT_REF_NAME) ?? nonEmpty(env.GITHUB_HEAD_REF) ?? nonEmpty(env.GITHUB_REF_NAME);
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}
