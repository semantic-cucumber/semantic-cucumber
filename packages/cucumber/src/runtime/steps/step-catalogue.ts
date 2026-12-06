import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import { stepPatternKey, type StepPattern } from '../../vocabulary/steps/step-pattern';

export interface StepEntry {
  readonly pattern: StepPattern;
  readonly role: NarrativeRole;
}

/** Knows nothing of Cucumber, so it is testable without running anything and reusable by static analysis. */
export class StepCatalogue {
  private readonly recorded: StepEntry[] = [];

  /** A duplicate is not an error: « C1 is completed » normally serves both to set a state and to check it. */
  record(entry: StepEntry): void {
    this.recorded.push(entry);
  }

  entries(): readonly StepEntry[] {
    return [...this.recorded];
  }

  rolesOf(pattern: StepPattern): NarrativeRole[] {
    const key = stepPatternKey(pattern);
    return this.recorded
      .filter((entry) => stepPatternKey(entry.pattern) === key)
      .map((entry) => entry.role);
  }

  /** For tests: the registration is global. */
  clear(): void {
    this.recorded.length = 0;
  }
}
