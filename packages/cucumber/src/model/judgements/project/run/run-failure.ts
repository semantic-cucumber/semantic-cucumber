import type { ScenarioRun, ScenarioStatus, ScenarioTally } from '../../../facts/run/execution';
import { statusesSaid, type StatusSaid } from '../../../facts/run/run-statuses';

// Cucumber's own rule (shouldCauseFailure), which sets the exit code: the console and the report must not tell another.
export function statusFailsTheRun(status: ScenarioStatus | StatusSaid, strict: boolean): boolean {
  if (status === 'pending') return strict;
  return status === 'failed' || status === 'undefined' || status === 'ambiguous';
}

/** A status a scenario failing its run ended in: one that failed, or one not defined, ambiguous, left to do. */
export interface FailingStatus {
  readonly status: 'failed' | StatusSaid;
  readonly count: number;
}

/** The scenarios failing the run by what each is, those that failed first: "1 failing" said of one not defined misleads. */
export function failingByStatusOf(tally: ScenarioTally, strict: boolean): FailingStatus[] {
  const unresolved = statusesSaid(tally).filter(({ status }) => statusFailsTheRun(status, strict));
  return [...(tally.failed > 0 ? [{ status: 'failed' as const, count: tally.failed }] : []), ...unresolved];
}

export function scenariosFailingTheRun(tally: ScenarioTally, strict: boolean): number {
  return failingByStatusOf(tally, strict).reduce((sum, { count }) => sum + count, 0);
}

export function playedStrictly(runs: readonly Pick<ScenarioRun, 'notStrict'>[]): boolean {
  return !runs.some((run) => run.notStrict === true);
}

// The console reads the strict mode off the runs: the summary keeps it for the report, the same.
export function summaryPlayedStrictly(summary: { readonly notStrict?: boolean } | null | undefined): boolean {
  return summary?.notStrict !== true;
}
