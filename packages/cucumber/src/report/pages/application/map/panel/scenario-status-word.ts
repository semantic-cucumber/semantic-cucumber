export interface ScenarioStatusWord {
  readonly text: string;
  readonly failed: boolean;
}

/** A scenario's status as a panel of the map says it: passed or failed, nothing for a scenario that did neither. */
export function scenarioStatusWordOf(status: string | undefined, words: { readonly passed: string; readonly failed: string }): ScenarioStatusWord | null {
  if (status === 'failed') return { text: words.failed, failed: true };
  return status === 'passed' ? { text: words.passed, failed: false } : null;
}
