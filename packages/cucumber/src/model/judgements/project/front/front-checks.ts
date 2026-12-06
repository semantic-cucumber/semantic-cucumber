import type { WayCoverage } from '../coverage/way-coverage';
import { failingWaysOf, stepLeftOutOfRun, unprovenWaysOf } from '../coverage/way-judgements';
import { codeOfAccessOutcome, type FrontSynthesis } from '../front-facet';

export type SynthesisCheckKey =
  | 'unvisited-pages'
  | 'scope-not-found'
  | 'never-enabled'
  | 'access-pages'
  | 'access-outcomes'
  | 'reserved-rights'
  | 'access-contradictions'
  | 'anonymous-admitted'
  | 'anonymous-access'
  | 'failing-ways'
  | 'unproven-ways';

/** One thing the corpus leaves aside, and how many. */
export interface SynthesisCheck {
  readonly key: SynthesisCheckKey;
  readonly missing: number;
  /** For the access outcomes: the HTTP codes of those it counts, in the order 401, 403, 404. */
  readonly codes?: readonly string[];
}

/** The part of the action coverage the home weighs: the pages to strengthen are a suggestion, on a count partly estimated. */
interface CoverageTotals {
  readonly neverEnabled: readonly unknown[];
  readonly scopesNotFound: readonly { readonly route: string; readonly roots: readonly string[] }[];
}

/**
 * The home's checks: what is left to do, in reading order, and the guarantees already held. A
 * check that cannot be measured (no coverage, no measured anonymity) is neither — claiming it held
 * would be a guarantee the run never gave.
 */
export function synthesisChecks(
  synthesis: Pick<FrontSynthesis, 'executed' | 'unvisitedPages' | 'access' | 'matrix' | 'untestedOnReserved' | 'untestedAnonymous' | 'anonymityMeasured' | 'contradictions'>,
  coverage: CoverageTotals | null,
  ways: readonly WayCoverage[] = [],
  openToAnonymous: readonly string[] = [],
): { readonly todo: readonly SynthesisCheck[]; readonly held: readonly SynthesisCheckKey[] } {
  // Every check reads what a run saw: without one, a zero is no news and a held guarantee a lie.
  if (!synthesis.executed) return { todo: [], held: [] };
  const todo: SynthesisCheck[] = [];
  const held: SynthesisCheckKey[] = [];
  const weigh = (key: SynthesisCheckKey, missing: number): void => {
    if (missing === 0) held.push(key);
    else todo.push({ key, missing });
  };
  weigh('unvisited-pages', synthesis.unvisitedPages.length);
  // A scope written for an element the screen holds proves nothing: only one that finds none is news.
  const rootsNotFound = coverage === null ? 0 : coverage.scopesNotFound.reduce((count, scope) => count + scope.roots.length, 0);
  if (rootsNotFound > 0) todo.push({ key: 'scope-not-found', missing: rootsNotFound });
  // An action never seen disabled proves no activation tested: only its presence is news.
  if (coverage !== null && coverage.neverEnabled.length > 0) todo.push({ key: 'never-enabled', missing: coverage.neverEnabled.length });
  // An outcome without a declared page cannot be recognised: the run did not miss it, and none is held while one is.
  const undeclared = codesOf(synthesis.access.filter((outcome) => outcome.route === undefined));
  const unreached = codesOf(synthesis.access.filter((outcome) => outcome.route !== undefined && !outcome.tested));
  if (undeclared.length > 0) todo.push({ key: 'access-pages', missing: undeclared.length, codes: undeclared });
  if (undeclared.length === 0 && unreached.length === 0) held.push('access-outcomes');
  else if (unreached.length > 0) todo.push({ key: 'access-outcomes', missing: unreached.length, codes: unreached });
  weigh('access-contradictions', synthesis.contradictions.length);
  // A run where no signed-out actor played proves nothing held: only a use case open to one is news.
  if (openToAnonymous.length > 0) todo.push({ key: 'anonymous-admitted', missing: openToAnonymous.length });
  weigh('reserved-rights', synthesis.untestedOnReserved.length);
  if (synthesis.anonymityMeasured) weigh('anonymous-access', synthesis.untestedAnonymous.length);
  // Only a run says whether a way works: without one, every way would read as unproven.
  const others = ways.flatMap((step) => step.ways.filter((way) => !way.isDefault));
  if (coverage !== null && others.length > 0) {
    weigh('failing-ways', failingWaysOf(ways).length);
    const unproven = unprovenWaysOf(ways, true).length;
    // The ways of a step the run left out were not played: none missing is then no guarantee that each was.
    if (unproven > 0 || !ways.some(stepLeftOutOfRun)) weigh('unproven-ways', unproven);
  }
  return { todo, held };
}

function codesOf(outcomes: readonly { readonly role: string }[]): string[] {
  return outcomes.map((outcome) => codeOfAccessOutcome(outcome.role)).sort();
}
