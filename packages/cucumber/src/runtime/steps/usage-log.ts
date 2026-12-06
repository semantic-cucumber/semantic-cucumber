import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import type { StepPattern } from '../../vocabulary/steps/step-pattern';

export interface StepUsage {
  readonly pattern: StepPattern;
  readonly declared: NarrativeRole;
  /** The role the scenario used it under. */
  readonly used: NarrativeRole;
  readonly text: string;
  readonly scenario: string;
  readonly feature: string;
}

/** The counterpart of the catalogue: what was used, against what was declared. Diagnostics compare the two. */
export class UsageLog {
  private readonly recorded: StepUsage[] = [];

  record(usage: StepUsage): void {
    this.recorded.push(usage);
  }

  entries(): readonly StepUsage[] {
    return [...this.recorded];
  }

  clear(): void {
    this.recorded.length = 0;
  }
}
