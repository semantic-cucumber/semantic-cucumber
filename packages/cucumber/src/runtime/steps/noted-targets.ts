import type { CheckVerb } from '../../vocabulary/steps/fact-verbs';
import type { SemanticOperation } from '../../vocabulary/steps/convention';
import type { PhraseStep } from './phrase-step';

export interface NotedCheck {
  readonly verb: CheckVerb;
  readonly target: unknown;
  readonly callback?: (...args: never[]) => unknown;
}

export interface NotedTargets {
  readonly phrase: string;
  readonly operation: SemanticOperation;
  readonly facets: unknown[];
  readonly checks: NotedCheck[];
}

// On globalThis: the formatter is a bundle of its own, with its own copy of this module.
const STORE = Symbol.for('@semantic-cucumber/noted-targets');

function notedByStep(): Map<PhraseStep, NotedTargets> {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= new Map<PhraseStep, NotedTargets>()) as Map<PhraseStep, NotedTargets>;
}

function notedFor(step: PhraseStep, operation: SemanticOperation): NotedTargets {
  const noted = notedByStep();
  const known = noted.get(step) ?? { phrase: step.phrase.source, operation, facets: [], checks: [] };
  noted.set(step, known);
  return known;
}

/** The target as written at the chain, before the verb reads a facet or an occurrence of it. */
export function noteFacetTarget(step: PhraseStep, operation: SemanticOperation, target: unknown): void {
  notedFor(step, operation).facets.push(target);
}

export function noteCheckTarget(step: PhraseStep, verb: CheckVerb, target: unknown, callback?: NotedCheck['callback']): void {
  notedFor(step, 'Fact').checks.push({ verb, target, ...(callback === undefined ? {} : { callback }) });
}

/** A phrase registered again, support code loaded twice in one process, is read from its last registration. */
export function notedTargets(): readonly NotedTargets[] {
  const byPhrase = new Map([...notedByStep().values()].map((noted) => [JSON.stringify([noted.operation, noted.phrase]), noted]));
  return [...byPhrase.values()];
}
