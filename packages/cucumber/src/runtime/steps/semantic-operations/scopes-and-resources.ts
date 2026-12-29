import { Actor } from '../../actors/actor';
import { identityOf } from '../../actors/actor-identity';
import { type SemanticOperation } from '../../../vocabulary/steps/convention';
import { scopeLedger } from '../../fact-checks/scope';
import { PhraseStep, type StepBody, type StepInput, namedArgument } from '../phrase-step';
import { FactFacets, type AppliedFacet } from '../../fact-checks/facets';
import { refuseComputedLabel } from './refusals';

/** The placeholders of a phrase whose type is this one, in order. */
function slotsOfType(step: PhraseStep, type: 'scope' | 'resource'): string[] {
  return step.phrase.slots.filter((slot) => slot.type.kind === 'named' && slot.type.name === type).map((slot) => slot.name);
}

const SCOPE_OPERATIONS: readonly SemanticOperation[] = ['ResourceInScope', 'ActorHasAccessToScope'];

const RESOURCE_OPERATIONS: readonly SemanticOperation[] = ['ResourceInScope', 'ActorPerforms'];

/** A scope or a resource means something to a few operations only: elsewhere it would be judged by nothing. */
export function refuseMisplacedScopeTypes(step: PhraseStep, operation: SemanticOperation): void {
  if (slotsOfType(step, 'scope').length > 0 && !SCOPE_OPERATIONS.includes(operation)) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …): a {x:scope} placeholder only means something to ResourceInScope and ` +
        'ActorHasAccessToScope. Here, write {x:string}.',
    );
  }
  if (slotsOfType(step, 'resource').length > 0 && !RESOURCE_OPERATIONS.includes(operation)) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …): a {x:resource} placeholder only means something to ResourceInScope and ` +
        'When.ActorPerforms. Here, write {x:string}.',
    );
  }
}

/** The literal scope label in 2nd position, taken out of what Cucumber receives. */
export function takeScopeLabel(passed: unknown[], operation: SemanticOperation): string | undefined {
  if (passed.length < 3) return undefined;
  refuseComputedLabel(passed, operation);
  return passed.splice(1, 1)[0] as string;
}

/** Exactly one scope per phrase: a `{x:scope}` placeholder, or the literal label. Returns the placeholder's name. */
export function requireOneScope(step: PhraseStep, label: string | undefined): string | undefined {
  const placeholders = slotsOfType(step, 'scope');
  const count = placeholders.length + (label === undefined ? 0 : 1);
  if (count === 0) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …) names no scope. Write it in the phrase, '… on order {order:scope}', ` +
        `or as a literal label: ${step.operation}('…', 'another customer', callback).`,
    );
  }
  if (count > 1) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …) names ${count} scopes: one per phrase, a {x:scope} placeholder or a ` +
        'literal label. Write a phrase per scope.',
    );
  }
  return placeholders[0];
}

function scopeOf(input: StepInput, label: string | undefined, placeholder: string | undefined): string {
  return label ?? String(input.values[placeholder as string]);
}

export function grantingScope(step: PhraseStep, grant: StepBody, label: string | undefined, placeholder: string | undefined): StepBody {
  return async function (this: unknown, input: StepInput): Promise<unknown> {
    const result = await grant.call(this, input);
    scopeLedger.grantScope(step.actorOf(input.values) as Actor, scopeOf(input, label, placeholder));
    return result;
  };
}

/**
 * The resources a `ResourceInScope` places: its `{x:resource}` placeholders, or the identifiers its callback
 * returns — only the suite knows which column identifies a resource. Never both, never neither.
 */
export function placingResources(step: PhraseStep, facets: FactFacets, label: string | undefined, placeholder: string | undefined): StepBody {
  const resourceSlots = slotsOfType(step, 'resource');
  return async function (this: unknown, input: StepInput): Promise<void> {
    const returned = designatingReturn(step, await facets.applyAll(this, input));
    scopeLedger.placeResources(placedResources(step, resourceSlots, input, returned), scopeOf(input, label, placeholder));
  };
}

/**
 * What designates the resources among the facets' returns. A single facet keeps its return as it is, and the
 * errors that judge it. Among several, at most one returns identifiers: two facets that return R1 and R2 are two
 * facts in one phrase, and joining the lists would hide it.
 */
function designatingReturn(step: PhraseStep, applied: readonly AppliedFacet[]): unknown {
  if (applied.length === 1) return applied[0]?.returned;
  const designating = applied.filter(({ returned }) => isStringList(returned) && returned.length > 0);
  if (designating.length > 1) {
    throw new Error(
      `${step.operation}('${step.phrase.source}'): two facets return identifiers (${designating.map(({ system }) => system).join(', ')}). ` +
        'One fact designates its resources once: return them from one facet only.',
    );
  }
  return designating[0]?.returned;
}

function placedResources(step: PhraseStep, resourceSlots: readonly string[], input: StepInput, returned: unknown): string[] {
  if (resourceSlots.length > 0) {
    // Only a list of identifiers designates: a callback that returns what its insert returned designates nothing.
    if (isStringList(returned)) {
      throw new Error(
        `${step.operation}('${step.phrase.source}', …) designates its resources twice: by {x:resource} and by the ` +
          'identifiers its callback returns. Keep one: the library does not choose between them.',
      );
    }
    return resourceSlots.map((name) => String(input.values[name]));
  }
  if (returned === undefined || (Array.isArray(returned) && returned.length === 0)) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …) declares no resource. Write it in the phrase, '… {hash:resource} …', ` +
        "or return the identifiers the callback created: (db, { table }) => { …; return table.hashes().map((row) => row.orderId); }.",
    );
  }
  if (!isStringList(returned) || returned.some((resource) => resource === '')) {
    throw new Error(
      `${step.operation}('${step.phrase.source}', …): its callback must return the identifiers of the resources, ` +
        `a list of non-empty strings — received: ${JSON.stringify(returned)}.`,
    );
  }
  return [...returned];
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** While the act runs, the resources its phrase targets: `Actor.performs` records them with the actor who acts. */
export function targetingResources(step: PhraseStep, act: StepBody): StepBody {
  const resourceSlots = slotsOfType(step, 'resource');
  if (resourceSlots.length === 0) return act;
  return function (this: unknown, input: StepInput): Promise<unknown> {
    return scopeLedger.targeting(
      resourceSlots.map((name) => String(input.values[name])),
      async () => act.call(this, input),
    );
  };
}

export function applyingRoles(step: PhraseStep, roles: readonly string[]): StepBody {
  return function (this: unknown, input: StepInput): unknown {
    return identityOf(step.actorOf(input.values) as Actor).assignRoles(roles);
  };
}

export function establishing(step: PhraseStep, property: EstablishableProperty): StepBody {
  return function (this: unknown, input: StepInput): unknown {
    return property.establish(step.actorOf(input.values), namedArgument(input));
  };
}

/** Recognized by its `establish`. */
interface EstablishableProperty {
  readonly name: string;
  establish(actor: unknown, values: unknown): unknown;
}

export function requireActorProperty(passed: readonly unknown[]): EstablishableProperty {
  const [, candidate] = passed;

  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof (candidate as EstablishableProperty).establish === 'function' &&
    typeof (candidate as EstablishableProperty).name === 'string'
  ) {
    return candidate as EstablishableProperty;
  }

  throw new Error(
    'The second argument of Given.ActorHasProperty is a fact — an ActorProperty with a name ' +
      `and an establish, passed directly. Received: ${typeof candidate}. Write ` +
      "Given.ActorHasProperty('the {customer} …', aFact).",
  );
}
