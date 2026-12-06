
import { httpCodeMeaning } from '../http-answers/http-code-meaning';
import type { ScenarioRun } from '../../../facts/run/execution';
import { ownershipGrant, type SuccessGrant } from '../ownership-grant';
import { isOutOfScope } from './out-of-scope';
import type { ScopedAct } from '../../../facts/run/observed-run';

/** Where the acts of a scenario stand against the declared scopes. */
export type ScopeRelation =
  | { readonly kind: 'inScope' }
  | { readonly kind: 'outOfScope'; readonly resource: string }
  | { readonly kind: 'unjudged'; readonly resource: string; readonly cause: UnjudgedCause };

/** Why a targeted resource cannot be judged: nothing places it, or the actor holds no scope. */
export type UnjudgedCause = 'resourceWithoutScope' | 'actorWithoutScope';

/**
 * The relation of a scenario's acts, compared by equality and nothing else: a resource is within reach
 * when one of its scopes is one of the actor's. One resource out of scope makes the whole scenario out of
 * scope — adding a product to an order one does not own is a possible leak even from an order one does (1).
 * `undefined` when no act targets a resource: nothing to judge.
 */
export function scopeRelationOf(acts: readonly ScopedAct[]): ScopeRelation | undefined {
  let unjudged: ScopeRelation | undefined;
  for (const act of acts) {
    for (const target of act.targets) {
      if (act.actorScopes.length === 0) unjudged ??= { kind: 'unjudged', resource: target.resource, cause: 'actorWithoutScope' };
      else if (target.scopes.length === 0) unjudged ??= { kind: 'unjudged', resource: target.resource, cause: 'resourceWithoutScope' };
      else if (isOutOfScope(act.actorScopes, target)) return { kind: 'outOfScope', resource: target.resource };
    }
  }
  if (unjudged !== undefined) return unjudged;
  return acts.some((act) => act.targets.length > 0) ? { kind: 'inScope' } : undefined;
}

/**
 * What a scenario's outcome says once its relation is known:
 * - in scope, a 2xx is nominal; a refusal is not named: a state, data or a business rule may cause it, and nothing
 *   written tells them apart;
 * - out of scope, a refusal (403, 404) covers the forbidden case, a 2xx that moved something — or answered
 *   something, for a read — is a possible leak, a 2xx that moved nothing or answered nothing an isolation;
 * - unjudged, a success is named, never assumed.
 */
export type ScopeReading = 'nominal' | 'forbiddenCovered' | 'possibleLeak' | 'isolated' | 'effectUnmeasured' | 'unjudgedSuccess';

const REFUSAL_CODES = new Set(['403', '404']);

export function readScope(relation: ScopeRelation, outcomes: readonly string[], successGrant: SuccessGrant): ScopeReading | undefined {
  const succeeds = outcomes.some((code) => httpCodeMeaning(code) === 'success');
  const refused = outcomes.some((code) => REFUSAL_CODES.has(code));
  switch (relation.kind) {
    case 'unjudged':
      return succeeds ? 'unjudgedSuccess' : undefined;
    case 'inScope':
      return succeeds ? 'nominal' : undefined;
    case 'outOfScope':
      if (refused) return 'forbiddenCovered';
      if (!succeeds) return undefined;
      if (successGrant === 'neutralised') return 'isolated';
      return successGrant === 'unmeasured' ? 'effectUnmeasured' : 'possibleLeak';
  }
}

/** A scenario's place against the scopes, and what its outcome says there. */
export interface ScenarioScope {
  readonly relation: ScopeRelation;
  readonly reading: ScopeReading | undefined;
}

/** A reading the end of the run and the report name: a possible leak, an unjudged success. */
export interface ScopeFinding {
  readonly scenario: string;
  readonly feature: string;
  readonly reading: 'possibleLeak' | 'unjudgedSuccess';
  readonly resource?: string;
  readonly cause?: UnjudgedCause;
}

interface ScenarioPlayed {
  readonly feature: string;
  readonly scenario: string;
  readonly key: string;
  readonly actions: readonly string[];
  readonly outcomes: readonly string[];
  readonly gherkin?: readonly { readonly legacy?: true }[];
}

/**
 * A phrase played by its former body declares nothing to the library: a ResourceInScope there places no scope, while
 * the When still records what it targets. Such a scenario is not judged on its scope rather than judged wrongly.
 */
function playedAFormerBody(scenario: ScenarioPlayed): boolean {
  return (scenario.gherkin ?? []).some((step) => step.legacy === true);
}

/** Each scenario whose acts targeted a resource, read from its runs; none without a run. */
export function readScenarioScopes(
  scenarios: readonly ScenarioPlayed[],
  runsOf: (played: readonly ScenarioPlayed[]) => readonly ScenarioRun[],
  isRead: (action: string) => boolean,
): Map<string, ScenarioScope> {
  const byKey = new Map<string, ScenarioScope>();
  for (const scenario of scenarios) {
    if (playedAFormerBody(scenario)) continue;
    const runs = runsOf([scenario]);
    const relation = scopeRelationOf(runs.flatMap((run) => run.scopedActs ?? []));
    if (relation === undefined) continue;
    const readOnly = scenario.actions.length > 0 && scenario.actions.every(isRead);
    byKey.set(scenario.key, { relation, reading: readScope(relation, receivedOutcomes(runs, scenario.outcomes), ownershipGrant(runs, readOnly)) });
  }
  return byKey;
}

/** The statuses the scenario's acts received; the codes its phrases read when no act knew its status. */
function receivedOutcomes(runs: readonly ScenarioRun[], phraseOutcomes: readonly string[]): readonly string[] {
  const received = runs.flatMap((run) => (run.scopedActs ?? []).flatMap((act) => (act.status === undefined ? [] : [String(act.status)])));
  return received.length > 0 ? [...new Set(received)] : phraseOutcomes;
}

const FINDINGS: ReadonlySet<ScopeReading> = new Set(['possibleLeak', 'unjudgedSuccess']);

export function scopeFindingsOf(scenarios: readonly ScenarioPlayed[], scopes: ReadonlyMap<string, ScenarioScope>): ScopeFinding[] {
  return scenarios.flatMap((scenario) => {
    const scope = scopes.get(scenario.key);
    if (scope?.reading === undefined || !FINDINGS.has(scope.reading)) return [];
    const { relation } = scope;
    return [
      {
        scenario: scenario.scenario,
        feature: scenario.feature,
        reading: scope.reading as ScopeFinding['reading'],
        ...(relation.kind === 'inScope' ? {} : { resource: relation.resource }),
        ...(relation.kind === 'unjudged' ? { cause: relation.cause } : {}),
      },
    ];
  });
}
