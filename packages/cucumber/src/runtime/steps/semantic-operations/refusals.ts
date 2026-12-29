import { viewsOfSuite } from '../../observation/reading/movement-system';
import type { ViewOfAFamily } from '../checked-targets';
import { unheldPartOf } from '../../systems/unheld-target';
import { Actor } from '../../actors/actor';
import { type SemanticOperation, writtenNameOf } from '../../../vocabulary/steps/convention';
import type { AnyObservable } from '../../observation/observation';
import { PhraseStep, type StepBody, type StepInput } from '../phrase-step';
import { type FactOperation } from './phrase-chains';
import { isBuiltBySemanticCucumber } from '@semantic-cucumber/system/internal';

/** How a check is written, for its refusals: `Then.Fact('…').changedIn`. */
export function checkOf(step: PhraseStep, verb: string): string {
  return `${step.operation}('${step.phrase.source}').${verb}`;
}

export function nameOf(target: unknown): string {
  const name = (target as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name : String(target);
}

export function checksChained(step: PhraseStep): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}', …) takes the phrase alone: chain each check, ` +
      'each with the verb of what it observes: .createdIn(table, …), .requested(call, …), .sent(message, …), .appears(element, …), .shown(element, …), .holdsIn(system, …).',
  );
}

export function requireLabel(passed: readonly unknown[], operation: SemanticOperation): void {
  if (passed.length >= 3 && typeof passed[passed.length - 1] === 'function') return;
  throw new Error(
    `${writtenNameOf(operation)} takes the reason for the rejection, then a callback that corrupts the credentials: ` +
      `${writtenNameOf(operation)}('the {customer} token has expired', 'expired token', ({ customer }) => customer.expireToken()).`,
  );
}

export function refuseComputedLabel(passed: readonly unknown[], operation: SemanticOperation): void {
  if (passed.length < 3) return;

  const [, label] = passed;
  if (typeof label === 'string') return;

  const { position, noun, example } = computedLabelHelp(operation);
  throw new Error(
    `The ${position} argument of ${writtenNameOf(operation)} is ${noun}, and it must be a string — received: ${typeof label}. ` +
      `Write ${writtenNameOf(operation)}('…', ${example}, callback), or a constant holding it, or omit it.`,
  );
}

function computedLabelHelp(operation: SemanticOperation): { position: string; noun: string; example: string } {
  if (operation === 'ActorHasAccessToScope') return { position: 'second', noun: 'the scope', example: "'another customer'" };
  return { position: 'second', noun: 'the authentication label', example: "'invalid credentials'" };
}

/** The role list in 2nd position (`ActorHasRoles`): strings, written or held by a constant the analysis follows. */
export function refuseComputedList(passed: readonly unknown[], operation: SemanticOperation): void {
  const [, values] = passed;
  if (Array.isArray(values) && values.every((value): value is string => typeof value === 'string')) return;

  throw new Error(
    `The second argument of ${writtenNameOf(operation)} must be an array of strings ` +
      `— received: ${Array.isArray(values) ? 'an array of other values' : typeof values}. ` +
      `Write ${writtenNameOf(operation)}('…', ['read-addresses'], callback), or a constant holding them.`,
  );
}

/**
 * Without it, nothing to snapshot before the act nor to hand the callback. A phrase that observes no system is not an
 * effect but a `Then.Result`.
 */
export function requireSystem(step: PhraseStep, verb: string, passed: readonly unknown[]): AnyObservable {
  const [, system] = passed;

  if (isSystem(system)) return system;

  throw new Error(
    `${checkOf(step, verb)}(…) takes the observed system first — the business view through which the effect is seen, ` +
      `not a category. Pass ${A_LIBRARY_SYSTEM}. Received: ${receivedAs(system)}. Write .${verb}(mailbox, (mails, { address }) => …).`,
  );
}

/**
 * A composite without parts observes nothing, so an absence checked on it always passes. An external
 * API's parts are its commands: one that declares only queries is such a composite.
 */
export function refuseObservingNothing(step: PhraseStep, verb: string, system: AnyObservable): void {
  const { leaves } = system as { readonly leaves?: unknown };
  if (!Array.isArray(leaves) || leaves.length > 0) return;

  const queries = Object.entries(system)
    .filter(([, member]) => (member as { readonly kind?: unknown } | null)?.kind === 'ResponseReceived')
    .map(([key]) => key);
  const remedy =
    queries.length === 0
      ? 'Observe a system that declares what it writes.'
      : `To check that a query is not called, observe the operation itself (${queries.join(', ')}): ` +
        `.not.requested(<system>.${queries[0]}, immediately()).`;
  throw new Error(
    `${checkOf(step, verb)}(${system.name}, …) observes nothing: "${system.name}" declares no command, ` +
      `and only commands are effects, so any assertion on it would pass. ${remedy}`,
  );
}

const SYSTEM_ROLE: Readonly<Record<FactOperation, { role: string; example: string }>> = {
  State: { role: 'the system whose state is set or checked', example: "State('…').applyIn(mailbox, (mailbox, { … }) => …)" },
  ResourceInScope: {
    role: 'the system the resource is created in',
    example: "ResourceInScope('a request {hash:resource} on order {order:scope}').applyIn(requestsDb, (db, { hash, order }) => …)",
  },
};

const MESSAGE_VIEW_FAMILIES: ReadonlySet<unknown> = new Set<ViewOfAFamily['family']>(['mail', 'bus', 'push']);

export function refuseMessageSystem(step: PhraseStep, system: unknown): void {
  const { name, family, semanticFamily } = (system ?? {}) as { name?: string; family?: unknown; semanticFamily?: unknown };
  if (semanticFamily !== 'message' && !MESSAGE_VIEW_FAMILIES.has(family)) return;
  throw new Error(
    `${checkOf(step, 'holdsIn')}(…) does not read messages, and "${name}" holds nothing but what was sent. ` +
      'Read it with .sent(…) on a mailbox, a topic or a push message, or with .not.sent(…, immediately()) when nothing was to be sent.',
  );
}

// Told as the steps compile, every view being declared by then, and only where the project declares one.
export function refuseUnheldTarget(step: PhraseStep, written: string, target: unknown): void {
  step.checkAtCompile(() => {
    const views = viewsOfSuite();
    const part = views.length === 0 ? undefined : unheldPartOf(target, views);
    if (part === undefined) return;
    throw new Error(
      `${written} reads "${nameOf(part)}", which no declared system holds. Declare it in a view, under its tables, keys, topics, messages ` +
        'or operations, or derive it from one of them with derived(…). If it is already declared, make sure the steps and the view load the same copy of @semantic-cucumber/system.',
    );
  });
}

/** The system a `.holdsIn` names, which the reading written after it reads. */
export function requireCheckedSystem(step: PhraseStep, system: unknown): { name: string } {
  if (isBuiltBySemanticCucumber(system)) return system as unknown as { name: string };
  throw new Error(
    `${checkOf(step, 'holdsIn')}(…) takes the system first, ${A_LIBRARY_SYSTEM}. ` +
      `Received: ${receivedAs(system)}. Write .holdsIn(ordersDb, (db, { … }) => db.…, (read) => read.should.…).`,
  );
}

const A_LIBRARY_SYSTEM = 'a view declared with Systems (for another database, cache or bus, write its engine with Adapters)';

function receivedAs(value: unknown): string {
  const name = (value as { name?: unknown } | null | undefined)?.name;
  return typeof name === 'string' ? `an object named "${name}"` : typeof value;
}

export function callbackExpected(step: PhraseStep, verb: string): Error {
  return new Error(`${checkOf(step, verb)}(system, …) expects its check as its last argument, after the reading of the system: (read, { … }) => read.should.….`);
}

export function readingExpected(step: PhraseStep, system: string): Error {
  return new Error(`${checkOf(step, 'holdsIn')}(${system}, …) takes the reading of the system, then the check of what it read: (db, { id }) => db.ordersOf(id), (read) => read.should.….`);
}

export function readingLeftUncalled(step: PhraseStep, system: string): Error {
  return new Error(`${checkOf(step, 'holdsIn')}(${system}, …): the reading returned a function instead of what it read. Call it, as (db, { id }) => db.ordersOf(id) does.`);
}

export function requireSystemNamed(system: unknown, operation: FactOperation, place: string): { name: string } {
  if (isBuiltBySemanticCucumber(system)) return system as unknown as { name: string };

  const { role, example } = SYSTEM_ROLE[operation];
  throw new Error(
    `${place} is ${role}, ${A_LIBRARY_SYSTEM}. ` +
      `Received: ${receivedAs(system)}. Write ${example}.`,
  );
}

function isSystem(value: unknown): value is AnyObservable {
  if (!isBuiltBySemanticCucumber(value)) return false;

  const candidate = value as unknown as Partial<AnyObservable>;
  return typeof candidate.mark === 'function' && typeof candidate.since === 'function';
}

/** A callback forgetting `Actors.create` or its `return` would go green and the next step fail far from its cause. */
export function demandingAnActor(code: StepBody): StepBody {
  return function (this: unknown, input: StepInput): unknown {
    const produced = code.call(this, input);

    return produced instanceof Promise ? produced.then(verify) : verify(produced);
  };
}

function verify(produced: unknown): Actor {
  if (produced instanceof Actor) return produced;

  throw new Error(
    'Given.Actor received no actor. Its callback must return the actor it creates: ' +
      '`({ actorName, actorType }) => Actors.create(actorName, actorType)`. Without this return, introducing ' +
      'the actor would produce nothing and the next step would fail far from its cause.',
  );
}

export function refusal(pattern: RegExp, operation: SemanticOperation): Error {
  return new Error(
    `${writtenNameOf(operation)} does not accept a regular expression: ${pattern}. ` +
      'A semantic operation names its placeholders and resolves them itself. Write the step as a ' +
      'phrase — "{customer} cancels order {orderId:word}" — or keep the ' +
      'definition as it is with Given/When/Then, which accept everything ' +
      'Cucumber accepts.',
  );
}
