export type OutputCheck = 'verified' | 'broken' | 'unplayed';

export function outputCheckOf(checkingStepStatuses: readonly string[]): OutputCheck | undefined {
  if (checkingStepStatuses.length === 0) return undefined;
  if (checkingStepStatuses.includes('failed')) return 'broken';
  return checkingStepStatuses.every((status) => status === 'passed') ? 'verified' : 'unplayed';
}

/** An absence is said verified only once a step proved it: no step naming it, only a scenario that passed every step did. */
export function absenceCheckOf(checkingStepStatuses: readonly string[], scenarioStatus: string | undefined): OutputCheck {
  return outputCheckOf(checkingStepStatuses) ?? (scenarioStatus === 'passed' ? 'verified' : 'unplayed');
}
