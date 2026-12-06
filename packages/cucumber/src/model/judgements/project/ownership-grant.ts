import type { ScenarioRun } from '../../facts/run/execution';
import type { ScopedAct } from '../../facts/run/observed-run';
import { httpCodeMeaning } from './http-answers/http-code-meaning';
import { isOutOfScope } from './cases/out-of-scope';
import { measuredEffectsOf } from '../../facts/run/measured-effects';

/**
 * A leak is only ever possible: an API may answer 204 and ignore the request, an effect seen may be a legitimate
 * one such as a refusal event, and a read's 2xx does not say its response held someone else's data.
 */
export type OwnershipGrant = 'possibleLeak' | 'neutralised' | 'unmeasured';

/** What any 2xx grants: on the actor's own resources, the code is enough. */
export type SuccessGrant = 'allowed' | OwnershipGrant;

export function ownershipGrant(runs: readonly ScenarioRun[], readOnly: boolean): OwnershipGrant {
  return readOnly ? readGrant(runs) : writeGrant(runs);
}

function writeGrant(runs: readonly ScenarioRun[]): OwnershipGrant {
  if (runs.some((run) => measuredEffectsOf(run).length > 0)) return 'possibleLeak';
  if (runs.some((run) => (run.measuredUnchanged?.length ?? 0) > 0)) return 'neutralised';
  return 'unmeasured';
}

/** Nothing moves on a read: what it let out is its response. */
function readGrant(runs: readonly ScenarioRun[]): OwnershipGrant {
  const answers = runs.flatMap((run) => (run.scopedActs ?? []).filter(isSuccessOnSomeoneElse).map((act) => act.emptyResponse));
  if (answers.includes(false)) return 'possibleLeak';
  if (answers.includes(true)) return 'neutralised';
  return 'unmeasured';
}

function isSuccessOnSomeoneElse(act: ScopedAct): boolean {
  return act.status !== undefined && httpCodeMeaning(String(act.status)) === 'success' && act.targets.some((target) => isOutOfScope(act.actorScopes, target));
}
