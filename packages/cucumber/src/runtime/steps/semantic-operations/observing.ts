import { deliveringDelta, deliveringPresent, notingRead } from '../../fact-checks/effects';
import { entriesRead } from '../../fact-checks/entries-read';
import { type CompositeDelta, type ReceivedCall, type RecordedRequest } from '@semantic-cucumber/system';
import { assertNoChange, descendantsOf, hasMoved, isComposite, type KeptNow } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from '../../observation/observation';
import { isAssertMarker, refuseNothingObserved, type AssertMarker } from '../../fact-checks/row-match';
import { explainingNeighbours } from '../../fact-checks/neighbour-facets';
import { PhraseStep, type StepBody, type StepInput } from '../phrase-step';
import { type Callback, repeating, takeCheckCallback, takeSystemReading } from './callbacks';
import { noticingEarlyEmptiness } from '../../observation/reading/early-emptiness';
import { VERBS_ON_STORED_DATA } from './fact-verbs';
import { readingThenVerifying, REMEDY, takingKeptThenNamed, takingObservedThenNamed, takingTheOneElementThenNamed } from './observed-callback';
import { isKeptByTheBrowser } from '../../fact-checks/kept-by-the-browser';
import { elementOf } from '../../front/elements/dom';
import { isOnScreen } from '../../fact-checks/screen-occurrences';
import { isDeclaredAsOne, refuseSeveralOnScreen } from '../../front/elements/one-on-screen';
import { type EffectDependencies } from './operation-dependencies';
import { callbackExpected, readingExpected, readingLeftUncalled, refuseObservingNothing, requireCheckedSystem, requireSystem } from './refusals';
import { type Body } from './step-body';
import { formatField } from '../../front/closest-element';
import { durationOf, repetitionOf, takeBudget, takeHold } from './step-options';

/**
 * `State` names the system only to say what the phrase is about — the cross-cutting views read it,
 * and a reader sees it without opening the callback. It measures no delta, so it is never recorded
 * in the effect catalog: nothing to snapshot before the act.
 */
export function observingState(step: PhraseStep, passed: unknown[], effects: EffectDependencies | undefined): Body {
  const system = takeObservedSystem(step, passed, effects);
  const budget = takeBudget(passed);
  const hold = takeHold(passed);
  const repetition = repetitionOf(budget, hold);
  if (typeof passed[passed.length - 1] !== 'function') throw callbackExpected(step, 'holdsIn');
  const check = takeCheckCallback(passed, step, 'holdsIn');
  const reading = takeSystemReading(passed, step);
  if (reading === undefined) throw readingExpected(step, system.name);
  let code: Callback = readingThenVerifying(reading, check, system.value, () => readingLeftUncalled(step, system.name));
  if (repetition !== undefined) code = repeating(code, repetition);
  return { code: system.notingRead(code) as StepBody, lasts: durationOf(budget, hold) };
}

interface DeclaredSystem {
  readonly value: { name: string };
  readonly name: string;
  readonly notingRead: (code: Callback) => Callback;
}

/**
 * The system in 2nd position of a `State`: declared, never measured. It measures nothing,
 * but it looks: without this mention, a database named by twelve setup phrases would pass for a silent system.
 */
function takeObservedSystem(step: PhraseStep, passed: unknown[], effects: EffectDependencies | undefined): DeclaredSystem {
  const named = requireCheckedSystem(step, passed[1]);
  passed.splice(1, 1);
  effects?.effects.mention(named.name);
  return { value: named, name: named.name, notingRead: notingReadIn(named, effects) };
}

export function notingReadIn(system: { name: string }, effects: EffectDependencies | undefined): (code: Callback) => Callback {
  return (code) => (effects === undefined ? code : (notingRead(code, system as unknown as AnyObservable, effects.observation) as Callback));
}

/**
 * A callback given carries the assertion; otherwise a marker says what to check; otherwise the bare verb checks that
 * something happened, and nothing more: what it would compare is written in a callback.
 */
export function observingEffect(
  step: PhraseStep,
  verb: string,
  passed: unknown[],
  effects: EffectDependencies | undefined,
  reading: 'change' | 'state' = 'change',
  anchored = false,
): Body {
  const system = requireSystem(step, verb, passed);
  refuseObservingNothing(step, verb, system);
  passed.splice(1, 1);

  const marker = takeAssertMarker(passed);
  const budget = takeBudget(passed);
  const hold = takeHold(passed);
  const mayReadTooEarly = readsTheScreen(verb, system) && hold === undefined && !anchored;
  const repetition = mayReadTooEarly ? noticingEarlyEmptiness(repetitionOf(budget, hold)) : repetitionOf(budget, hold);
  const lasts = durationOf(budget, hold);
  const provided = typeof passed[passed.length - 1] === 'function' ? takeCheckCallback(passed, step, verb) : undefined;

  const checked =
    provided !== undefined
      ? handingTheReading(step, provided, verb, system)
      : marker !== undefined
        ? markedAssertion(step, marker, system)
        : isCallTarget(system)
          ? somethingCalled(system)
          : somethingHappenedIn(system.name, verb);
  // A bare check of a whole system reads no part: its failure shows the requests as they were measured.
  const code = isCallTarget(system) || (provided !== undefined && holdsCallTargets(system)) ? readingCalls(checked, system) : checked;

  if (effects === undefined) {
    // The declarative form needs the delta machinery: without `initSemantics` it can find nothing,
    // and says so rather than registering a mute phrase that would go green.
    const unactivated = provided === undefined ? requiresActivation(step.phrase.source) : (() => {
      throw requiresActivationError(step.phrase.source);
    });
    return { code: unactivated, lasts };
  }

  if (reading === 'state') {
    effects.effects.mention(system.name);
    const absence = marker?.assertion === 'hidden' || marker?.assertion === 'none';
    return { code: deliveringPresent(code, system, effects.observation, repetition, !absence) as StepBody, lasts };
  }
  effects.effects.record({ pattern: step.phrase.source as never, system });
  const measured = explainingNeighbours(deliveringDelta(code, system, effects.observation, repetition), system, effects.observation) as StepBody;
  return { code: isCallTarget(system) ? notingNearMisses(measured, system) : measured, lasts };
}

function readsTheScreen(verb: string, system: object): boolean {
  if (verb !== 'shown' && verb !== 'appears') return false;
  return isOnScreen(system) || (system as { screen?: unknown }).screen !== undefined;
}

interface ReadSystem {
  readonly name: string;
  readonly description?: unknown;
  readonly screen?: { readonly projection?: { readonly description?: string } };
}

function handingTheReading(step: PhraseStep, provided: Callback, verb: string, system: ReadSystem): Callback {
  if (isKeptByTheBrowser(system)) return takingKeptThenNamed(provided, system.name);
  const element = elementOf(system);
  // A `.holdsIn` has no form without a callback to fall back on.
  if (verb !== 'shown' || !isDeclaredAsOne(element)) return takingObservedThenNamed(provided, namedInAFailure(system), remedyOf(verb));
  return takingTheOneElementThenNamed(provided, namedInAFailure(system), element, () => visibilityMismatch(step.phrase.source, true, false));
}

// Removing the callback is a way out only for a verb that stands without one.
function remedyOf(verb: string): string {
  return verb === 'holdsIn' || VERBS_ON_STORED_DATA.has(verb) ? REMEDY.ofACheckWithoutBareForm : REMEDY.ofAVerb;
}

// An element of a page is known by the name its page declares, else by its description, which is its key in the page
// when it has none. An operation describes itself in a text, where what the browser reads gives a function that says
// what it last read.
function namedInAFailure(system: ReadSystem): string {
  const element = elementOf(system);
  if (element?.name !== undefined) return `"${element.name}"`;
  const described = typeof system.description === 'string' ? system.description : (element?.description ?? system.screen?.projection?.description);
  return described ?? system.name;
}

/**
 * What the browser keeps under one name, compared with its mark: the callback of a change receives what it keeps now,
 * as the one of a `.holdsIn` does, and is never called when nothing changed, a value a Given posed passing otherwise.
 */
export function observingKeptChange(step: PhraseStep, verb: string, passed: unknown[], effects: EffectDependencies | undefined, absent: boolean): Body {
  const system = requireSystem(step, verb, passed);
  passed.splice(1, 1);
  const budget = takeBudget(passed);
  const hold = takeHold(passed);
  const lasts = durationOf(budget, hold);
  const provided = typeof passed[passed.length - 1] === 'function' ? takingKeptThenNamed(takeCheckCallback(passed, step, verb), system.name) : undefined;
  if (effects === undefined) return { code: requiresActivation(step.phrase.source), lasts };

  effects.effects.record({ pattern: step.phrase.source as never, system });
  const code = absent ? leftAsItWas(system.name) : handingWhatIsKept(system.name, provided);
  return { code: deliveringDelta(code, system, effects.observation, repetitionOf(budget, hold)) as StepBody, lasts };
}

function handingWhatIsKept(name: string, provided: Callback | undefined): Callback {
  return function (this: unknown, change: unknown, input: unknown): unknown {
    if (change === undefined) throw new Error(`"${name}" did not change during this When.`);
    return provided?.call(this, (change as KeptNow).value, input);
  };
}

function leftAsItWas(name: string): Callback {
  return (change: unknown) => {
    if (change === undefined) return;
    const kept = (change as KeptNow).value;
    throw new Error(`"${name}" changed during this When: the browser now keeps ${kept === undefined ? 'nothing under it' : formatField(undefined, name, kept)}.`);
  };
}

/** A command or a mail: its delta is read as calls, and it can say which calls reached its route with another body. */
interface CallTarget {
  readonly description?: string;
  readonly name: string;
  callOf(request: RecordedRequest): ReceivedCall;
  nearMissesNote?(): Promise<string | undefined>;
}

function isCallTarget(target: unknown): target is CallTarget {
  return typeof (target as Partial<CallTarget> | null)?.callOf === 'function';
}

// Marked on the failure itself: the note is read once, after the last round of a within, not at every round.
const FAILED_WITHOUT_CALL = Symbol('failedWithoutCall');

interface WholeOfCalls {
  deltaReadBy(delta: CompositeDelta, read: (part: unknown, leaf: unknown) => unknown): CompositeDelta;
}

function holdsCallTargets(target: unknown): target is WholeOfCalls {
  return typeof (target as Partial<WholeOfCalls> | null)?.deltaReadBy === 'function' && descendantsOf(target as AnyObservable).some(isCallTarget);
}

function callsOf(delta: unknown, target: unknown): unknown {
  if (isCallTarget(target) && Array.isArray(delta)) return (delta as RecordedRequest[]).map((request) => target.callOf(request));
  if (holdsCallTargets(target) && isComposite(delta)) return target.deltaReadBy(delta, callsOf);
  return delta;
}

function readingCalls(code: Callback, target: unknown): Callback {
  return async function (this: unknown, delta: unknown, input: unknown): Promise<unknown> {
    const calls = callsOf(delta, target);
    try {
      const returned = await code.call(this, calls, input);
      reportCallsReadAsRequests(calls, delta);
      return returned;
    } catch (error) {
      if (Array.isArray(calls) && calls.length === 0 && error instanceof Error) Object.assign(error, { [FAILED_WITHOUT_CALL]: true });
      throw error;
    }
  };
}

/** A check that found no call says the calls the route received with another body (a mail of another template). */
function notingNearMisses(code: StepBody, target: CallTarget): StepBody {
  return async function (this: unknown, input: StepInput): Promise<unknown> {
    try {
      return await code.call(this, input);
    } catch (error) {
      if (!(error instanceof Error) || !(FAILED_WITHOUT_CALL in error)) throw error;
      const note = await target.nearMissesNote?.().catch(() => undefined);
      if (note !== undefined) error.message = `${error.message}\n${note}`;
      throw error;
    }
  };
}

// A delta read by its parts, or one that holds its rows by kind of change, is one object: counted as an element, a
// whole system would pass with nothing in it.
function somethingHappenedIn(system: string, verb: string): Callback {
  return (delta: unknown) => {
    if (Array.isArray(delta) || delta === undefined || delta === null) refuseNothingObserved(delta);
    else if (!hasMoved(delta)) throw new Error(`${NOTHING_HAPPENED[verb] ?? 'Nothing changed in'} "${system}" during this When.`);
    readNothingOf(delta);
  };
}

const NOTHING_HAPPENED: Readonly<Record<string, string>> = { sent: 'Nothing was sent to', requested: 'Nothing was requested of' };

function somethingCalled(target: CallTarget): Callback {
  return (calls: unknown) => {
    if (Array.isArray(calls) && calls.length === 0) throw new Error(`"${target.description ?? target.name}" was not requested during this When.`);
    readNothingOf(calls);
  };
}

// A verb with no callback says that something changed, never what: its content stays to verify.
function readNothingOf(delivered: unknown): void {
  entriesRead.report(delivered, []);
}

/** The marker is for the library, not for Cucumber. */
function takeAssertMarker(passed: unknown[]): AssertMarker | undefined {
  const markerIndex = passed.findIndex(isAssertMarker);
  if (markerIndex === -1) return undefined;
  return passed.splice(markerIndex, 1)[0] as AssertMarker;
}

/** The synthesised callback of a marked check: the element visible for `.shown`, hidden for `.not.shown`, or the empty slice an absence verb checks. */
function markedAssertion(step: PhraseStep, marker: AssertMarker, system?: AnyObservable): Callback {
  const pattern = step.phrase.source;
  // The visibility truth, when the observable exposes it (a DOM through `select`; never a database
  // nor a mail): `.shown` and `.not.shown` prefer it, and fall back on empty/non-empty.
  const withVisibility = system as { visible?: () => Promise<boolean> } | undefined;
  const readVisibility = typeof withVisibility?.visible === 'function' ? withVisibility.visible : undefined;

  return async function (this: unknown, delta: unknown): Promise<void> {
    if (marker.assertion === 'none') {
      assertNoChange(delta);
      return;
    }
    const wantVisible = marker.assertion === 'visible';
    if (wantVisible) refuseSeveralOnScreen(elementOf(system), delta as readonly unknown[]);
    if (readVisibility !== undefined) {
      const shown = await readVisibility();
      if (shown !== wantVisible) throw visibilityMismatch(pattern, wantVisible, shown);
      return;
    }
    if (wantVisible) refuseNothingObserved(delta);
    else assertNoChange(delta);
  };
}

function visibilityMismatch(pattern: unknown, wantVisible: boolean, shown: boolean): Error {
  return new Error(
    `Then.Fact('${String(pattern)}'): .${wantVisible ? 'shown' : 'not.shown'} expects the element ` +
      `to be ${wantVisible ? 'visible' : 'hidden'}, but the driver sees it ${shown ? 'visible' : 'hidden'}.`,
  );
}

/** A declarative form used without `initSemantics` says so instead of going green. */
function requiresActivation(pattern: unknown): StepBody {
  return () => {
    throw requiresActivationError(pattern);
  };
}

function requiresActivationError(pattern: unknown): Error {
  return new Error(
    `Then.Fact('${String(pattern)}') requires the library to be activated by initSemantics: without it, ` +
      'no delta is measured. Call initSemantics.',
  );
}

// The observation keeps the requests the calls were built from, one call per request in the same order.
function reportCallsReadAsRequests(calls: unknown, requests: unknown): void {
  const read = entriesRead.takenFrom(calls);
  if (read === undefined || !Array.isArray(calls) || !Array.isArray(requests)) return;
  entriesRead.report(requests, read === 'all' ? 'all' : read.map((call) => requests[calls.indexOf(call)]));
}
