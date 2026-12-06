import { httpCodeMeaning } from '../http-answers/http-code-meaning';
import type { Branch, ScenarioReference } from '../../../branches';
import type { ContextOutcome, PermissionContext } from '../model';
import { refusalOfCode, type GrantOf } from './rights';

interface ContextBucket {
  readonly actor: string;
  readonly roles: readonly string[];
  readonly scope: readonly string[];
  readonly scopeKind: 'access' | 'ownership' | null;
  readonly scopeRelation: Branch['scopeRelation'];
  readonly outcomes: Set<string>;
  readonly played: ScenarioReference[];
  readonly first: Branch;
  rolesExplicit: boolean;
  scopeExplicit: boolean;
  scenarios: number;
}

/**
 * One row per observed actor type, role and scope. A row with neither role nor scope is dropped unless it has a
 * scope relation: a variable scope shows no label, its relation names it.
 */
export function buildContexts(branches: readonly Branch[], grantOf: GrantOf): PermissionContext[] {
  return contextBucketsOf(branches)
    .map((bucket) => contextOf(bucket, grantOf))
    // In scope before out of scope: the nominal context reads first, as it does across labels.
    .sort((a, b) => orderOf(a).localeCompare(orderOf(b)));
}

function orderOf(context: PermissionContext): string {
  return `${context.actor}|${context.roles.join(' · ')}|${context.scope.join(' · ')}|${context.scopeRelation === 'outOfScope' ? 1 : 0}`;
}

/** The row a branch falls in, and the row a context is: one key, so that a context finds its branches again. */
export function contextKeyOf(setting: Pick<Branch, 'actor' | 'roles' | 'scope' | 'scopeRelation'>): string {
  return `${setting.actor}|${setting.roles.join(' · ')}|${setting.scope.join(' · ')}|${setting.scopeRelation ?? ''}`;
}

function contextBucketsOf(branches: readonly Branch[]): ContextBucket[] {
  const buckets = new Map<string, ContextBucket>();
  for (const branch of branches) {
    if (branch.roles.length === 0 && !branch.rolesExplicit && branch.scope.length === 0 && branch.scopeRelation === undefined) continue;
    const key = contextKeyOf(branch);
    const bucket =
      buckets.get(key) ??
      {
        actor: branch.actor,
        roles: branch.roles,
        scope: branch.scope,
        scopeKind: branch.scopeKind,
        scopeRelation: branch.scopeRelation,
        outcomes: new Set<string>(),
        played: [],
        first: branch,
        rolesExplicit: false,
        scopeExplicit: false,
        scenarios: 0,
      };
    for (const outcome of branch.outcomes) bucket.outcomes.add(outcome);
    bucket.played.push(...branch.played);
    bucket.rolesExplicit = bucket.rolesExplicit || branch.rolesExplicit;
    bucket.scopeExplicit = bucket.scopeExplicit || branch.scopeExplicit;
    bucket.scenarios += branch.scenarios;
    buckets.set(key, bucket);
  }
  return [...buckets.values()];
}

function contextOf(bucket: ContextBucket, grantOf: GrantOf): PermissionContext {
  // A context that ever returns a 2xx covers the action, so it cannot be the cause of its 403.
  const succeeds = [...bucket.outcomes].some((code) => httpCodeMeaning(code) === 'success');
  const reasonOf = (code: string): ContextOutcome['reason'] => {
    if (code === '403' && succeeds) return null;
    return refusalOfCode(code, bucket)?.reason ?? null;
  };
  const grantOfCode = (code: string): ContextOutcome['grant'] => {
    if (httpCodeMeaning(code) === 'success') return grantOf({ ...bucket.first, played: bucket.played });
    return refusalOfCode(code, bucket) === null ? 'inconclusive' : 'refused';
  };
  return {
    actor: bucket.actor,
    roles: bucket.roles,
    scope: bucket.scope,
    rolesExplicit: bucket.rolesExplicit,
    scopeExplicit: bucket.scopeExplicit,
    scopeKind: bucket.scopeKind,
    ...(bucket.scopeRelation === undefined ? {} : { scopeRelation: bucket.scopeRelation }),
    outcomes: [...bucket.outcomes].sort().map((code) => ({ code, grant: grantOfCode(code), reason: reasonOf(code) })),
    scenarios: bucket.scenarios,
  };
}
