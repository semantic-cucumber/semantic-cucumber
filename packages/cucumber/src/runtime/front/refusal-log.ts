import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';
import type { RefusalKind } from './access-denied';

export interface RefusalRecord extends ScenarioIdentity {
  readonly refusal: { readonly kind: RefusalKind; readonly atOpening?: true };
}

// Kept beside the execution log, like its stores: the formatter reads it in the same process, once the run is over.
const REFUSALS = Symbol.for('semantic-cucumber.refusals');

function refusals(): RefusalRecord[] {
  const holder = globalThis as unknown as Record<symbol, RefusalRecord[] | undefined>;
  holder[REFUSALS] ??= [];
  return holder[REFUSALS];
}

export function recordRefusal(scenario: ScenarioIdentity, refusal: RefusalRecord['refusal']): void {
  refusals().push({ ...scenario, refusal });
}

export function snapshotRefusals(): readonly RefusalRecord[] {
  return [...refusals()];
}

/** For the tests, which must not leak into one another. */
export function forgetRefusalRecords(): void {
  refusals().length = 0;
}
