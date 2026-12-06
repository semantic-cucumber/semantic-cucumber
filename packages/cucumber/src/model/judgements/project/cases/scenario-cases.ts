import { classifyOutcome, type HttpAccess, type OutcomeKind } from '../../../../vocabulary/outcome-kind';
import type { ScenarioScope, ScopeReading, ScopeRelation } from './scope-reading';

/**
 * The case an outcome covers once the scope is judged. Out of scope, a refusal — a 404 included,
 * the resource being known out of reach — and a 2xx that moved nothing cover the forbidden case; a possible leak
 * covers nothing, its 2xx being no nominal. Elsewhere the code alone decides.
 */
export function caseKindUnderScope(code: string, reading: ScopeReading | undefined, access?: HttpAccess): OutcomeKind | undefined {
  const kind = classifyOutcome(code, access);
  if (reading === 'forbiddenCovered' && (kind === 'forbidden' || kind === 'notFound')) return 'forbidden';
  if (reading === 'isolated' && kind === 'nominal') return 'forbidden';
  if (reading === 'possibleLeak' && kind === 'nominal') return undefined;
  return kind;
}

/**
 * The cases of its action's checklist a scenario covers, once each, in the order of its outcomes. A scenario
 * whose outcome was never read covers « undetermined »: it does not vanish from the count.
 */
export function scenarioCases(outcomes: readonly string[], reading: ScopeReading | undefined, access?: HttpAccess): OutcomeKind[] {
  const codes = outcomes.length > 0 ? outcomes : [''];
  const kinds = codes.flatMap((code) => {
    const kind = code === '' ? 'undetermined' : caseKindUnderScope(code, reading, access);
    return kind === undefined ? [] : [kind];
  });
  return [...new Set(kinds)];
}

/** What a scenario says of the case it tests, as the model hands it to a reader (an IDE, the report). */
export interface ScenarioCase {
  readonly cases: readonly OutcomeKind[];
  /** Absent when no act targeted a resource, or without a run: the scope was not judged. */
  readonly scope?: { readonly relation: ScopeRelation['kind']; readonly reading?: ScopeReading };
}

export function scenarioCaseOf(outcomes: readonly string[], scope: ScenarioScope | undefined, access?: HttpAccess): ScenarioCase {
  return {
    cases: scenarioCases(outcomes, scope?.reading, access),
    ...(scope === undefined
      ? {}
      : { scope: { relation: scope.relation.kind, ...(scope.reading === undefined ? {} : { reading: scope.reading }) } }),
  };
}
