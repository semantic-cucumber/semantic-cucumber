import { httpCodeMeaning } from '../http-answers/http-code-meaning';
import type { Branch } from '../../../branches';
import type { Right } from '../model';
import { ownershipGrant, type SuccessGrant } from '../ownership-grant';
import type { RunsOf } from '../run/run-reading';

export type GrantOf = (branch: Branch) => SuccessGrant;

export function successGrant(branch: Branch, runsOf: RunsOf, readOnly: boolean): SuccessGrant {
  return branch.scopeRelation === 'outOfScope' ? ownershipGrant(runsOf(branch.played), readOnly) : 'allowed';
}

/** A 2xx in one state and a 403 in another is `allowed`: the 403 is a state branch, not a refusal of the actor. */
export function rightsOf(branches: readonly Branch[], grantOf: GrantOf): Right[] {
  interface Aggregate {
    readonly codes: Set<string>;
    possibleLeak: boolean;
    neutralised: boolean;
    unmeasured: boolean;
    roleRefused: boolean;
    scopeRefused: boolean;
    /** A 404 beyond the declared scope: the resource hidden from the actor, a refusal of scope. */
    hiddenOutOfScope: boolean;
  }
  const byActor = new Map<string, Aggregate>();
  for (const branch of branches) {
    const agg =
      byActor.get(branch.actor) ??
      { codes: new Set<string>(), possibleLeak: false, neutralised: false, unmeasured: false, roleRefused: false, scopeRefused: false, hiddenOutOfScope: false };
    const success = grantOf(branch);
    for (const outcome of branch.outcomes) {
      if (httpCodeMeaning(outcome) !== 'success' || success === 'allowed') agg.codes.add(outcome);
      else agg[success] = true;
    }
    for (const outcome of branch.outcomes) noteRefusal(agg, outcome, refusalOfCode(outcome, branch));
    byActor.set(branch.actor, agg);
  }

  return [...byActor.entries()]
    .map(([actor, agg]) => ({ actor, ...verdict(agg.codes, agg, agg) }))
    .sort((a, b) => a.actor.localeCompare(b.actor));
}

function noteRefusal(agg: { roleRefused: boolean; scopeRefused: boolean; hiddenOutOfScope: boolean }, code: string, refusal: CodeRefusal | null): void {
  if (refusal?.reason === 'role') agg.roleRefused = true;
  if (refusal?.reason === 'scope') {
    if (code === '404') agg.hiddenOutOfScope = true;
    else agg.scopeRefused = true;
  }
}

export interface CodeRefusal {
  readonly reason: 'auth' | 'role' | 'scope' | null;
}

/** What a code says of a refusal: a 401 refuses the authentication, a 403 for what the scenario set, a 404 beyond the scope hides the resource. None for a code that refuses nothing. */
export function refusalOfCode(code: string, setting: Pick<Branch, 'rolesExplicit' | 'scopeExplicit' | 'scopeRelation'>): CodeRefusal | null {
  if (code === '401') return { reason: 'auth' };
  if (code === '403') return { reason: refusalCauseOf(setting) };
  if (code === '404' && setting.scopeRelation === 'outOfScope') return { reason: 'scope' };
  return null;
}

/** What a 403 is put down to: what the scenario set, the scope ruled out once the resource is known within it. */
export function refusalCauseOf(setting: Pick<Branch, 'rolesExplicit' | 'scopeExplicit' | 'scopeRelation'>): 'role' | 'scope' | null {
  const scopeSet = setting.scopeExplicit && setting.scopeRelation !== 'inScope';
  // With role and scope both set, no one can tell which blocks.
  if (setting.rolesExplicit && !scopeSet) return 'role';
  if (scopeSet && !setting.rolesExplicit) return 'scope';
  return null;
}

/** A possible leak prevails, even over the actor's own successes: it is the defect to see. A 401 prevails over a refusal: authentication fails before authorisation. */
export function verdict(
  codes: ReadonlySet<string>,
  refusals: { readonly roleRefused: boolean; readonly scopeRefused: boolean; readonly hiddenOutOfScope: boolean },
  ownership: { readonly possibleLeak: boolean; readonly neutralised: boolean; readonly unmeasured: boolean },
): Pick<Right, 'grant' | 'reason'> {
  if (ownership.possibleLeak) return { grant: 'possibleLeak', reason: null };
  if ([...codes].some((code) => httpCodeMeaning(code) === 'success')) return { grant: 'allowed', reason: null };
  if (codes.has('401')) return { grant: 'refused', reason: 'auth' };
  if (codes.has('403') || refusals.hiddenOutOfScope) {
    const reason = refusals.roleRefused ? 'role' : refusals.scopeRefused || refusals.hiddenOutOfScope ? 'scope' : null;
    return { grant: 'refused', reason };
  }
  if (ownership.neutralised) return { grant: 'neutralised', reason: null };
  if (ownership.unmeasured) return { grant: 'unmeasured', reason: null };
  if (codes.size > 0) return { grant: 'inconclusive', reason: null };
  return { grant: 'unknown', reason: null };
}
