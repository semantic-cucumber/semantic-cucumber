import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../observation/attempts/forget-records';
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

export interface CutStepsRecord extends ScenarioIdentity {
  readonly cutWaySteps: readonly string[];
}

const CUT_STEPS = Symbol.for('semantic-cucumber.cut-steps');

function cutSteps(): CutStepsRecord[] {
  const holder = globalThis as unknown as Record<symbol, CutStepsRecord[] | undefined>;
  holder[CUT_STEPS] ??= [];
  return holder[CUT_STEPS];
}

export function recordCutSteps(scenario: ScenarioIdentity, cutWaySteps: readonly string[]): void {
  cutSteps().push({ ...scenario, cutWaySteps });
}

export function snapshotCutSteps(): readonly CutStepsRecord[] {
  return [...cutSteps()];
}

export function recordRefusal(scenario: ScenarioIdentity, refusal: RefusalRecord['refusal']): void {
  refusals().push({ ...scenario, refusal });
}

export function snapshotRefusals(): readonly RefusalRecord[] {
  return [...refusals()];
}

export function forgetRefusalsOf(scenario: ScenarioIdentity): void {
  forgetRecordsOf(refusals(), scenario);
  forgetRecordsOf(cutSteps(), scenario);
}

/** For the tests, which must not leak into one another. */
export function forgetRefusalRecords(): void {
  refusals().length = 0;
  cutSteps().length = 0;
}
