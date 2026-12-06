import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';

export interface CurrentStep {
  readonly role: NarrativeRole | undefined;
  readonly text: string;
  readonly scenario: string;
  readonly feature: string;
}

/**
 * Cucumber only exposes the current step in a `BeforeStep` hook, while step definitions run right after: this holder
 * bridges the two. It is the library's only mutable state, kept here. A class rather than a module variable so tests
 * can instantiate their own.
 */
export class CurrentStepHolder {
  private current: CurrentStep | undefined;

  enter(step: CurrentStep): void {
    this.current = step;
  }

  leave(): void {
    this.current = undefined;
  }

  /** `undefined` outside a run: a step can be played without the hook installed. */
  get(): CurrentStep | undefined {
    return this.current;
  }
}
