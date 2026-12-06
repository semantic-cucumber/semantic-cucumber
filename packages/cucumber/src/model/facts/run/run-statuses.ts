import type { ScenarioStatus, ScenarioTally, UntalliedStatus } from './execution';

/** The gravest first. */
export const UNTALLIED_STATUSES: readonly UntalliedStatus[] = ['undefined', 'ambiguous', 'unknown', 'pending', 'skipped'];

/** How grave a status is, the lowest first: a failure, then the statuses the tally names apart in their order, a pass last. */
export function gravityOf(status: ScenarioStatus): number {
  if (status === 'failed') return 0;
  if (status === 'passed') return UNTALLIED_STATUSES.length + 2;
  const untallied = UNTALLIED_STATUSES.indexOf(status as UntalliedStatus);
  return untallied === -1 ? UNTALLIED_STATUSES.length + 1 : untallied + 1;
}

/** A scenario whose executions ended differently is told by the gravest of them: the last run and the stack matrix alike. */
export function gravestStatusOf(statuses: readonly ScenarioStatus[]): ScenarioStatus {
  return statuses.reduce<ScenarioStatus>((gravest, status) => (gravityOf(status) < gravityOf(gravest) ? status : gravest), 'passed');
}

export type StatusSaid = UntalliedStatus | 'unfinished';

/** The statuses a last run names beside its passed and failed scenarios: the report's « Last run » and the console alike. */
export function statusesSaid(tally: ScenarioTally): { readonly status: StatusSaid; readonly count: number }[] {
  const { byStatus } = tally;
  if (byStatus === undefined) {
    const grouped: [StatusSaid, number][] = [['undefined', tally.other], ['unfinished', tally.unfinished ?? 0]];
    return grouped.filter(([, count]) => count > 0).map(([status, count]) => ({ status, count }));
  }
  return UNTALLIED_STATUSES.flatMap((status) => {
    const count = byStatus[status] ?? 0;
    return count > 0 ? [{ status, count }] : [];
  });
}
