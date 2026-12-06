import { referenceKeyOf, type EffectsNotJudged, type ScenarioRun } from '../../../facts/run/execution';
import { reachedItsChecks } from '../migration/unverified-effects';
import { referenceRuns } from './stack-matrix';

/** Why an execution is not judged on its unchecked effects: it did not pass, or the closing set it apart. */
export type UnjudgedReason = 'notPassed' | EffectsNotJudged;

const REASONS_AS_SAID: readonly UnjudgedReason[] = ['notPassed', 'eventReceived', 'notOneUseCase', 'formerStep', 'noAct'];

export type ScopedRun = Pick<ScenarioRun, 'feature' | 'line' | 'scenario' | 'stack' | 'effectsNotJudged'> & { readonly status?: string };

/**
 * What the findings on unverified effects cover, so that "none" never reads wider than it is. Counted in executions:
 * a way of doing the run did not play for a scenario was observed by no one, and is in neither number.
 */
export interface EffectsScope {
  readonly executions: number;
  readonly judged: number;
  /** As many as the executions unless a scenario was played by several ways of doing. */
  readonly scenarios: number;
  readonly reasons: readonly UnjudgedReason[];
}

export function effectsScopeOf(runs: readonly ScopedRun[]): EffectsScope {
  // The report details the reference stack only: another stack's run is not another execution to judge.
  const played = referenceRuns(runs);
  const reasons = played.map(unjudgedReasonOf);
  return {
    executions: played.length,
    judged: reasons.filter((reason) => reason === undefined).length,
    scenarios: new Set(played.map(referenceKeyOf)).size,
    reasons: REASONS_AS_SAID.filter((reason) => reasons.includes(reason)),
  };
}

function unjudgedReasonOf(run: ScopedRun): UnjudgedReason | undefined {
  return reachedItsChecks(run) ? run.effectsNotJudged : 'notPassed';
}
