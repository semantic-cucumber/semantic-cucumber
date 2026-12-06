import { BROWSER_ROUTE } from '../declarations/families';
import { pageVariableOf } from '../declarations/pages';
import { CHECK_VERBS, FACET_OF_VERB, negationOf, type CheckVerb } from '../../vocabulary/steps/fact-verbs';
import type { SemanticOperation } from '../../vocabulary/steps/convention';
import { closingOf, splitTopLevel } from '../sources/constant-values';

/** One check of a `Then.Fact`: its verb, and the identifier of what it reads, as written. */
export interface FactCheckDeclaration {
  readonly verb: CheckVerb;
  readonly observes: string;
  /** What the check asserts is not there: a callback whose result is `….should.beEmpty()` or `….should.beAbsent()`. */
  readonly absent?: true;
}

export const ROUTE_FACADE = 'UI.RouteIs';

export interface PhraseHead {
  readonly operation: SemanticOperation | undefined;
  readonly facade: string | undefined;
  /** The refusal the phrase declares by its facade: of access (`Then.UI.AccessDenied`) or on business grounds (`Then.UI.BusinessRefusal`). */
  readonly refusal: 'access' | 'business' | undefined;
}

/**
 * What `RouteIs` and a refusal `.notifiedBy(page)` register, `Then.Fact(…).holdsIn(Browser.route, …)`: the page
 * or the budget they are given is no observed system.
 */
const ROUTE_CHECK: FactCheckDeclaration = { verb: 'holdsIn', observes: BROWSER_ROUTE.variable };

interface ObservedRead {
  readonly observes: string | undefined;
  readonly absent: boolean;
  readonly checks: readonly FactCheckDeclaration[];
  readonly routePage?: string;
}

export function observedReadOf({ operation, facade, refusal }: PhraseHead, afterFirstArg: string, body: string, pages: ReadonlySet<string>): ObservedRead {
  if (facade === ROUTE_FACADE) return { observes: undefined, absent: false, checks: [ROUTE_CHECK], ...withRoutePage(readObserved(afterFirstArg)) };
  const notified = refusal === undefined ? undefined : notifiedCheckOf(body, pages);
  if (notified !== undefined) return { observes: undefined, absent: false, checks: [notified] };
  // `ActorProperty`'s 2nd-position identifier looks like an `observes` but is a fact, not an observed system.
  const observes = operation === 'ActorProperty' ? undefined : readObserved(afterFirstArg);
  return { observes, absent: observes !== undefined && assertsAbsence(afterFirstArg), checks: operation === 'Fact' ? readChecks(body) : [] };
}

// What `RouteIs` is given in second position is its page, or a budget held in a constant, which no page bears the name of.
function withRoutePage(identifier: string | undefined): Pick<ObservedRead, 'routePage'> {
  return identifier === undefined ? {} : { routePage: identifier };
}

const NOTIFIER = /\.notifiedBy\(\s*([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\s*[,)]/u;

/**
 * At run, `notifiedBy` reads the route of a page and what an element shows. A bare name no declared page bears is
 * not read: it may hold a page under another name, and read as an element it would name a state the run never reads.
 */
function notifiedCheckOf(body: string, pages: ReadonlySet<string>): FactCheckDeclaration | undefined {
  const notifier = NOTIFIER.exec(body)?.[1];
  if (notifier === undefined) return undefined;
  if (pages.has(pageVariableOf(notifier))) return ROUTE_CHECK;
  return notifier.includes('.') ? { verb: 'shown', observes: notifier } : undefined;
}

/** The system identifier of each `.applyIn(…)` chained to a declaration; anything else in 1st position is not read. */
export function readFacets(body: string): string[] {
  return [...body.matchAll(/\.applyIn\(\s*([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\s*,/gu)].map((match) => match[1] ?? '');
}

const CHECK = new RegExp(String.raw`\.(not\.)?(${CHECK_VERBS.join('|')})\(\s*([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\s*[,)]`, 'gu');

/** The system identifier of each check chained to a `Then.Fact`, with its verb; anything else in 1st position is not read. */
function readChecks(body: string): FactCheckDeclaration[] {
  return [...body.matchAll(CHECK)].map((match) => {
    const written = match[2] as CheckVerb;
    const verb = match[1] === undefined ? written : (negationOf(written) ?? written);
    const target = match[3] ?? '';
    const facet = FACET_OF_VERB[verb];
    // Its arguments read as the former head's after the phrase: `, observable, budget?, assertion`.
    const opening = (match.index ?? 0) + match[0].indexOf('(');
    const absent = assertsAbsence(`, ${argumentsOfCheck(body, opening, verb)}`);
    return { verb, observes: facet === undefined ? target : `${target}.${facet}`, ...(absent ? { absent: true as const } : {}) };
  });
}

const BUDGET = /^(?:within|throughout)\s*\(/;

// Read up to its own closing bracket, where the check chained after it would be taken for its callback. A
// `.holdsIn(system, reading, check)` verifies in its last function: the reading written before it asserts nothing.
function argumentsOfCheck(body: string, opening: number, verb: CheckVerb): string {
  const closing = closingOf(body, opening);
  if (closing === -1) return body.slice(opening + 1);
  const written = splitTopLevel(body.slice(opening + 1, closing));
  const [reading, check] = written.slice(-2);
  const readsFirst = verb === 'holdsIn' && written.length >= 3 && check?.includes('=>') === true && reading !== undefined && !BUDGET.test(reading);
  return `${(readsFirst ? [...written.slice(0, -2), check] : written).join(', ')})`;
}

/**
 * A property chain right after the phrase (`inventory.reserveStock`, `shippingDb.tables.shipment.created`). A
 * callback or a combinator (`(sent) => …`, `together(…)`) is not captured on purpose: only an identifier resolves.
 */
const OBSERVED = /^\s*,\s*([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\s*[,)]/u;

export function readObserved(rest: string): string | undefined {
  return OBSERVED.exec(rest)?.[1];
}

/**
 * A callback whose whole result is an absence: the first `should` of `(rows) => rows.where(…).should.beEmpty()` or of
 * `(kept) => kept.should.beAbsent()`, or a block that returns either. A callback that asserts anything else first
 * stays an assertion of presence: guessing the opposite of what a step checks is worse than not knowing.
 */
function assertsAbsence(rest: string): boolean {
  return ABSENCE_IN_CALLBACK.test(rest);
}

const ABSENCE_IN_CALLBACK =
  /^\s*,\s*[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*\s*,\s*(?:(?:within|throughout)\s*\([^)]*\)\s*,\s*)?(?:async\s+)?(?:\([^)]*\)|[\p{L}_$][\p{L}\p{N}_$]*)\s*=>\s*(?:\{\s*return\s+)?(?:(?!\.should\b)[^;])*\.should\s*\.\s*be(?:Empty|Absent)\s*\(/u;
