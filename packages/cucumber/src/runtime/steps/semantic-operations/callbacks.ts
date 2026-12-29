import { type SemanticOperation, writtenNameOf } from '../../../vocabulary/steps/convention';
import { type Repetition } from '../../fact-checks/effects';
import { LegacyFallback } from '../legacy';
import { type WayAlternatives, type Ways } from '../ways';
import { namedArgument, PhraseStep, type StepBody, type StepInput } from '../phrase-step';

/** `(system, { …placeholders })`: the system the facet applies in, then exactly what the Gherkin says. */
export function systemThenNamed(code: Callback, system: unknown): Callback {
  return function (this: unknown, input: unknown): unknown {
    return code.call(this, system, namedArgument(input as StepInput));
  };
}

type UserCallback = (this: unknown, named: Record<string, unknown>) => unknown;

/** The user's callback, given the Gherkin's input as one named object. */
export function takingNamed(code: Callback): StepBody {
  const body = function (this: unknown, input: StepInput): unknown {
    return (code as UserCallback).call(this, namedArgument(input));
  };
  Object.defineProperty(body, 'length', { value: 1 });
  return body;
}

/** `.via(label, callback)`: each way receives the same named object as the default way. */
export function namingWays(inner: WayAlternatives, pattern: string, operation: string, fallback: LegacyFallback): Ways {
  const ways: Ways = {
    via(label, way) {
      if (typeof way === 'function') refusePositionalCallback(way, pattern, 1, `${operation} way "${String(label)}"`);
      inner.via(label, typeof way === 'function' ? (takingNamed(way) as Callback) : way);
      return ways;
    },
    forLegacyScenarios: (code) => fallback.declare(code),
  };
  return ways;
}

/** What the library brings first: the incoming event of an `MessageReceived`, the system of a fact. */
const BROUGHT_FIRST: ReadonlySet<SemanticOperation> = new Set(['MessageReceived', 'State', 'ResourceInScope']);

export function takeCallback(passed: unknown[], operation: SemanticOperation): Callback {
  const code = passed[passed.length - 1];
  if (typeof code !== 'function') {
    throw new Error(`${writtenNameOf(operation)}('${String(passed[0])}', …) expects a callback as its last argument.`);
  }
  refusePositionalCallback(code as Callback, String(passed[0]), BROUGHT_FIRST.has(operation) ? 2 : 1, writtenNameOf(operation));
  passed.pop();
  return code as Callback;
}

/**
 * A check's callback: what the library brings first, the delta, the system or a result, then the named object. Without
 * a verb, the callback is the one of the operation itself.
 */
export function takeCheckCallback(passed: unknown[], step: PhraseStep, verb?: string): Callback {
  const code = passed.pop() as Callback;
  refusePositionalCallback(code, step.phrase.source, 2, verb ?? step.operation);
  return refusingAnUncalledCheck(code, `${step.operation}('${step.phrase.source}')${verb === undefined ? '' : `.${verb}`}`);
}

/** The reading written before the check of a `.holdsIn(system, reading, check)`, when there is one. */
export function takeSystemReading(passed: unknown[], step: PhraseStep): Callback | undefined {
  if (typeof passed[passed.length - 1] !== 'function') return undefined;
  const reading = passed.pop() as Callback;
  refusePositionalCallback(reading, step.phrase.source, 2, 'holdsIn');
  return reading;
}

/**
 * Only a rejection fails a check: a callback that returns a check uncalled, `(button) => button.should.beDisabled`,
 * would pass without checking anything. Refused rather than applied, which would be a second way to write a check.
 */
function refusingAnUncalledCheck(code: Callback, written: string): Callback {
  const refused = (returned: unknown): unknown => {
    if (typeof returned !== 'function') return returned;
    throw new Error(
      `${written}: the callback returned a function instead of checking what it read. A check is called on what was read, as ` +
        '(field, { text }) => field.should.beInvalid(text) calls it.',
    );
  };
  const checked = function (this: unknown, ...args: unknown[]): unknown {
    const returned = code.apply(this, args);
    return returned instanceof Promise ? returned.then(refused) : refused(returned);
  };
  Object.defineProperty(checked, 'length', { value: code.length });
  return isMadeByTheLibrary(code) ? madeByTheLibrary(checked) : checked;
}

const libraryMade = new WeakSet<object>();

/**
 * A callback the library writes itself, which fails by its own means or selects what an absence must not find: it
 * calls no check, and is not refused for it.
 */
export function madeByTheLibrary<Code extends (...received: never[]) => unknown>(code: Code): Code {
  libraryMade.add(code);
  return code;
}

export function isMadeByTheLibrary(code: object): boolean {
  return libraryMade.has(code);
}

/**
 * A callback declaring more arguments than it receives was written for positional arguments: it
 * would read `undefined` without a word. Refused at definition, with the form it now takes.
 */
export function refusePositionalCallback(code: Callback, pattern: string, accepted: number, operation: string): void {
  if (code.length <= accepted) return;
  const form = accepted === 2 ? '(brought, { …placeholders, table, docString })' : '({ …placeholders, table, docString })';
  throw new Error(
    `${operation}('${pattern}', …): the callback declares ${code.length} arguments, and receives ${accepted}: ` +
      `${form}. The placeholders arrive by name in one object — ({ customer, orderId }) => …`,
  );
}

/** Replays a phrase with the given strategy: `retrying` (end up passing) or `sustaining` (hold the window). */
export function repeating(code: Callback, drive: Repetition): Callback {
  return async function (this: unknown, ...args: unknown[]): Promise<unknown> {
    return drive(() => code.apply(this, args));
  };
}

/** The operation's meaning is enough: a callback would be a second source. */
export function refuseCallback(passed: readonly unknown[], operation: SemanticOperation): void {
  if (!passed.slice(1).some((value) => typeof value === 'function')) return;
  const remedy =
    operation === 'ActorSignedOut'
      ? 'the library itself removes what the actor presents'
      : "the library authenticates the actor on its first act, through credentials() or authenticate()";
  throw new Error(
    `${writtenNameOf(operation)} does not take a callback: ${remedy}. For corrupted credentials, ` +
      'use ActorHasInvalidCredentials.',
  );
}

export type Callback = (this: unknown, ...args: unknown[]) => unknown;
