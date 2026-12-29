import { isActorsAct, OPERATIONS_BY_KEYWORD, SEMANTIC_OPERATIONS, writtenNameOf, type Keyword, type SemanticOperation } from '../../../vocabulary/steps/convention';
import { LegacyFallback, type Legacy } from '../legacy';
import { parsePhrase } from '../../../vocabulary/steps/phrase';
import { atCucumberBoundary, PhraseStep, type ActorRequirement } from '../phrase-step';
import { namingWays } from './callbacks';
import { applyingIn, checkingFact } from './fact-check';
import { type Define, type OperationDependencies } from './operation-dependencies';
import { type FactOperation, type WithKeywordOperations, type WithOperations } from './phrase-chains';
import { refusal } from './refusals';
import { refuseMisplacedScopeTypes } from './scopes-and-resources';
import { stepBody } from './step-body';
import { resultChain } from '../result-check';
import { atGesturePace } from './gesture-pace';
import { refuseMisplacedStepOptions, takeStepOptions, withTimeFor, withTimeForGestures, withTimeOnceChecked } from './step-options';

/** Attaches every operation to a registration function. */
export function withOperations<T extends Define>(define: T, dependencies: OperationDependencies = {}): WithOperations<T> {
  return attachOperations(define, SEMANTIC_OPERATIONS, undefined, dependencies) as WithOperations<T>;
}

/** Attaches to a keyword only the operations idiomatic under it: `Then.` offers no action to perform. */
export function withKeywordOperations<K extends Keyword, T extends Define>(
  keyword: K,
  define: T,
  dependencies: OperationDependencies = {},
): WithKeywordOperations<T, K> {
  return attachOperations(define, OPERATIONS_BY_KEYWORD[keyword], keyword, dependencies) as WithKeywordOperations<T, K>;
}

function attachOperations<T extends Define>(
  define: T,
  operations: readonly SemanticOperation[],
  keyword: Keyword | undefined,
  dependencies: OperationDependencies,
): T {
  for (const operation of operations) {
    Object.defineProperty(define, keyword === undefined ? operation : writtenNameOf(operation), {
      value: expressionsOnly(define, operation, keyword, dependencies),
      enumerable: false,
      configurable: true,
    });
  }

  return define;
}

/** The actors an operation's phrase must name: the one it acts on, or at least the one who acts. */
const ACTOR_REQUIREMENT: Partial<Record<SemanticOperation, ActorRequirement>> = {
  ActorPerforms: 'atLeastOne',
  ActorInteractsWithUI: 'atLeastOne',
  ActorHasRoles: 'one',
  ActorHasAccessToScope: 'one',
  ActorProperty: 'one',
  ActorSignedIn: 'one',
  ActorSignedOut: 'one',
  ActorHasInvalidCredentials: 'one',
  HttpStatus: 'atMostOne',
};

function expressionsOnly<T extends Define>(
  define: T,
  operation: SemanticOperation,
  keyword: Keyword | undefined,
  { effects, ways, phrases, legacy, useCaseTag }: OperationDependencies,
): T {
  return ((...args: never[]) => {
    const passed = [...(args as unknown[])];
    const [pattern] = passed;

    if (pattern instanceof RegExp) throw refusal(pattern, operation);
    // Cucumber raises its own, more precise, error for a malformed call.
    if (typeof pattern !== 'string') return define(...(passed as never[]));

    const step = new PhraseStep(parsePhrase(pattern), keyword === undefined ? `Step.${operation}` : `${keyword}.${writtenNameOf(operation)}`, ACTOR_REQUIREMENT[operation] ?? 'none');
    refuseMisplacedScopeTypes(step, operation);
    const options = takeStepOptions(passed);
    const body = stepBody({ operation, step, passed, ways, useCaseTag });
    refuseMisplacedStepOptions(step, passed);
    const fallback = new LegacyFallback(step, legacy, () => effects?.effects.declareFormerBody(step.phrase.source as never));

    const [, ...rest] = passed;
    const checks = body.checks;
    const timed = checks === undefined ? withTimeFor(options, body.lasts) : withTimeOnceChecked(options, () => checks.lasts());
    const cucumberOptions = isActorsAct(operation) ? withTimeForGestures(timed) : timed;
    // A timeout the project wrote bounds the step itself: the pace of its gestures does not stand in for it.
    const code = isActorsAct(operation) && options?.timeout === undefined ? atGesturePace(step, body.code) : body.code;
    define(...([pattern, ...(cucumberOptions === undefined ? [] : [cucumberOptions]), ...rest, atCucumberBoundary(step, code, fallback)] as never[]));
    phrases?.track(step);
    if (body.facets !== undefined) return applyingIn(body.facets, step, operation as FactOperation, effects, fallback);
    if (checks !== undefined) return checkingFact(checks, step, effects, fallback);
    if (body.result !== undefined) return resultChain(body.result, fallback);
    return body.ways === undefined ? legacyChain(fallback) : namingWays(body.ways, pattern, writtenNameOf(operation), fallback);
  }) as T;
}

function legacyChain(fallback: LegacyFallback): Legacy {
  return { forLegacyScenarios: (code) => fallback.declare(code) };
}

export type { FactChain, FactCheckChain, WithKeywordOperations, WithOperations } from './phrase-chains';

export type { EffectDependencies, OperationDependencies, PhraseDependencies } from './operation-dependencies';
