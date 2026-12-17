import type { AccessAttempt, PageVisit } from '../../facts/project/pages';
import type { ScenarioEntry } from '../../facts/project/scenarios';
import type { ActRecord } from '../../facts/run/observed-run';
import type { PageAccess } from '../../../vocabulary/outcome-kind';

/**
 * Who asks for a page: an actor type, with the roles a scenario set on purpose — or nobody at
 * all. An act that presented no credentials looks the same to the app whoever made it, so every
 * anonymous act shares one context: a state the run measured, not an actor type.
 */
export interface AccessContext {
  readonly actor: string;
  readonly roles: readonly string[];
  readonly anonymous?: true;
  /** Credentials presented but damaged on purpose (`ActorHasInvalidCredentials`), for this reason. */
  readonly invalid?: string;
}

/** What the access matrix reads of a scenario. */
export interface ContextualScenario extends Pick<ScenarioEntry, 'actors' | 'rolesByActor'> {
  readonly acts?: readonly ActRecord[];
  readonly visits?: readonly PageVisit[];
  readonly access?: readonly (Pick<AccessAttempt, 'target' | 'act'> & { readonly outcome: string })[];
}

export const ANONYMOUS_CONTEXT: AccessContext = { actor: '', roles: [], anonymous: true };

export function contextKey(context: AccessContext): string {
  return context.anonymous === true ? 'anonymous' : `${context.actor}|${context.roles.join(',')}|${context.invalid ?? ''}`;
}

// Signed in through the form, the actor holds whatever identity the application gave: no declared context is it.
function contextOfAct(act: ActRecord, scenario: ContextualScenario): AccessContext | undefined {
  if (act.throughSignIn === true) return undefined;
  if (!act.authenticated) return ANONYMOUS_CONTEXT;
  const identified: AccessContext = { actor: act.actor, roles: rolesOf(scenario, act.actor) };
  return act.invalid === undefined ? identified : { ...identified, invalid: act.invalid };
}

/** The contexts a scenario's acts were in; an actor whose acts were never measured counts as identified. */
export function contextsOf(scenario: ContextualScenario): AccessContext[] {
  return scenario.actors.flatMap((actor): AccessContext[] => {
    const states = (scenario.acts ?? []).filter((act) => act.actor === actor);
    if (states.length === 0) return [{ actor, roles: rolesOf(scenario, actor) }];
    return states.flatMap((act) => contextOfAct(act, scenario) ?? []);
  });
}

function rolesOf(scenario: ContextualScenario, actor: string): string[] {
  return [...(scenario.rolesByActor?.[actor] ?? [])].sort();
}

function inContext(scenario: ContextualScenario, context: AccessContext): boolean {
  return contextsOf(scenario).some((own) => contextKey(own) === contextKey(context));
}

function actIn(act: ActRecord | undefined, scenario: ContextualScenario, context: AccessContext): boolean {
  if (act === undefined) return inContext(scenario, context);
  const own = contextOfAct(act, scenario);
  return own !== undefined && contextKey(own) === contextKey(context);
}

/**
 * Whether the scenario reached the page in this context. A page counts in the state its actor arrived in: a visitor
 * signed in by the form is no longer the anonymous act it started as. A model older than the measure has no visits,
 * and its scenario counts in every context it had.
 */
export function reachedIn(scenario: ContextualScenario, route: string, context: AccessContext): boolean {
  if (scenario.visits === undefined) return inContext(scenario, context);
  return scenario.visits.some((visit) => visit.route === route && actIn(visit.act, scenario, context));
}

/** The outcomes the scenario met in this context asking for the page, among those given. */
export function outcomesIn(scenario: ContextualScenario, route: string, context: AccessContext, among: readonly string[]): string[] {
  return (scenario.access ?? [])
    .filter((attempt) => attempt.target === route && among.includes(attempt.outcome) && actIn(attempt.act, scenario, context))
    .map((attempt) => attempt.outcome);
}

/** What the corpus shows of one context on one page. */
export interface AccessCell {
  /** Scenarios of this context that went through the page. */
  readonly reached: number;
  /** The access outcomes (401/403) this context met when asking for the page. */
  readonly refused: readonly string[];
}

/** A case a page's declared access expects, named as a use case's grid names it. */
export type PageCase = 'nominal' | 'unauthenticated' | 'forbidden';

export interface PageCaseProof {
  readonly kind: PageCase;
  readonly proven: boolean;
}

/**
 * The cases a page's declared access expects, as the grid of a use case of the same access does: a public page,
 * that a signed-out user gets in; a reserved one, that a signed-in user gets in and a signed-out one is refused (401);
 * one that asks for a right, that a signed-in user is refused too (403), the role never named. A page that declares nothing expects
 * nothing: only a model written before pages declared their access has one.
 */
export function pageCasesOf(access: PageAccess | undefined, cells: readonly AccessCell[], contexts: readonly AccessContext[]): PageCaseProof[] {
  if (access === undefined) return [];
  const signedOut = (index: number): boolean => contexts[index]?.anonymous === true;
  const signedIn = (index: number): boolean => !signedOut(index) && contexts[index]?.invalid === undefined;
  const seen = (holds: (cell: AccessCell, index: number) => boolean): boolean => cells.some(holds);
  if (access === 'public') return [{ kind: 'nominal', proven: seen((cell, index) => signedOut(index) && cell.reached > 0) }];
  const reserved: PageCaseProof[] = [
    { kind: 'nominal', proven: seen((cell, index) => signedIn(index) && cell.reached > 0) },
    { kind: 'unauthenticated', proven: seen((cell) => cell.refused.includes('UNAUTHENTICATED')) },
  ];
  if (access === 'authenticated') return reserved;
  return [...reserved, { kind: 'forbidden', proven: seen((cell, index) => signedIn(index) && cell.refused.includes('FORBIDDEN')) }];
}

/** The case a signed-out user stands for on a page: getting in on a public one, being refused on a reserved one. */
export function signedOutCaseOf(access: PageAccess): PageCase {
  return access === 'public' ? 'nominal' : 'unauthenticated';
}

/**
 * A page declared public whose application refused someone, or declared open to any signed-in user whose application
 * refused one of them: the declaration is wrong, or the guard a mistake.
 */
export interface DeclarationContradiction {
  readonly refusals: readonly string[];
  /** The contexts, by their column, the refusals were met in. */
  readonly contexts: readonly number[];
}

// Only a refusal measured contradicts: a reserved page reached by a signed-out user may show nothing of its content.
export function contradictionOf(access: PageAccess | undefined, cells: readonly AccessCell[]): DeclarationContradiction | undefined {
  const contradicts = contradictingRefusals(access);
  if (contradicts === undefined) return undefined;
  const refusedIn = (cell: AccessCell) => cell.refused.filter(contradicts);
  const contexts = cells.flatMap((cell, index) => (refusedIn(cell).length > 0 ? [index] : []));
  if (contexts.length === 0) return undefined;
  return { refusals: [...new Set(cells.flatMap(refusedIn))].sort(), contexts };
}

// A refusal of a signed-in user is the only one that says a page open to all of them asks for a right after all.
function contradictingRefusals(access: PageAccess | undefined): ((refusal: string) => boolean) | undefined {
  if (access === 'public') return () => true;
  if (access === 'authenticated') return (refusal) => refusal === 'FORBIDDEN';
  return undefined;
}

/** A page of the matrix: who got in and who was refused, in each context, and what its declared access expects. */
export interface AccessRow {
  readonly route: string;
  readonly role: string;
  readonly access?: PageAccess;
  readonly cells: readonly AccessCell[];
  readonly cases: readonly PageCaseProof[];
  /** The case the signed-out column stands for, among `cases`: getting in on a public page, a refusal on a reserved one. */
  readonly signedOut?: PageCaseProof;
  /** Declared public, yet refused someone: what the run measured against the declaration. */
  readonly contradiction?: DeclarationContradiction;
}

export function accessRowOf(
  page: { readonly route?: string; readonly role?: string; readonly access?: PageAccess },
  cells: readonly AccessCell[],
  contexts: readonly AccessContext[],
): AccessRow {
  const { access } = page;
  const cases = pageCasesOf(access, cells, contexts);
  const signedOut = access === undefined ? undefined : cases.find((kase) => kase.kind === signedOutCaseOf(access));
  const contradiction = contradictionOf(access, cells);
  return {
    route: page.route as string,
    role: page.role ?? 'CONTENT',
    ...(access === undefined ? {} : { access }),
    cells,
    cases,
    ...(signedOut === undefined ? {} : { signedOut }),
    ...(contradiction === undefined ? {} : { contradiction }),
  };
}
