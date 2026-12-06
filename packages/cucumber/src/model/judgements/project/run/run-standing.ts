import type { ScenarioStatus } from '../../../facts/run/execution';

/**
 * How a scenario stands in a run. Left out, the run did not have to play it: nothing is said against it. Skipped, the
 * run was to play it and observed nothing of it: what it would have proven stays missing, for that reason. Played
 * otherwise, whatever its end.
 */
export type RunStanding = 'leftOut' | 'skipped' | 'played';

export function runStandingOf(status: ScenarioStatus | undefined): RunStanding {
  if (status === undefined) return 'leftOut';
  return status === 'skipped' ? 'skipped' : 'played';
}
