import { Actor } from '../../actors/actor';
import { type SemanticOperation, writtenNameOf } from '../../../vocabulary/steps/convention';
import type { AnyObservable } from '../../observation/observation';
import { PhraseStep, type StepBody, type StepInput } from '../phrase-step';
import { type FactOperation } from './phrase-chains';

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
      `not a category. Received: ${typeof system}. Write .${verb}(mailbox, (mails, { address }) => …).`,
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

/** The system a `.holdsIn` names, which the reading written after it reads. */
export function requireCheckedSystem(step: PhraseStep, system: unknown): { name: string } {
  if (typeof system === 'object' && system !== null && 'name' in system) return system as { name: string };
  throw new Error(
    `${checkOf(step, 'holdsIn')}(…) takes the system first — the business view, not a category. Received: ${typeof system}. ` +
      'Write .holdsIn(ordersDb, (db, { … }) => db.…, (read) => read.should.…).',
  );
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
  if (typeof system === 'object' && system !== null && 'name' in system) {
    return system as { name: string };
  }

  const { role, example } = SYSTEM_ROLE[operation];
  throw new Error(
    `${place} is ${role} — the business view, not a category. ` +
      `Received: ${typeof system}. Write ${example}.`,
  );
}

function isSystem(value: unknown): value is AnyObservable {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<AnyObservable>;
  return typeof candidate.mark === 'function' && typeof candidate.since === 'function';
}

/** A callback forgetting `createActor` or its `return` would go green and the next step fail far from its cause. */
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
      '`({ actorName, actorType }) => createActor(actorName, actorType)`. Without this return, introducing ' +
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
