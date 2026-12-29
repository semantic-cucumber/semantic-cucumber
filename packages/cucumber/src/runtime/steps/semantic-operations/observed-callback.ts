import { assertionEvidence } from '../../fact-checks/assertion-evidence';
import { noteEmptinessRead } from '../../observation/reading/early-emptiness';
import { entriesRead, type EntriesRead } from '../../fact-checks/entries-read';
import { isPartialRecord } from '../../fact-checks/deep-subset';
import type { Selector } from '../../front/elements/dom';
import { refuseSeveralOnScreen } from '../../front/elements/one-on-screen';
import { elementVocabulary } from '../../observed-values/element-states';
import { keptValue } from '../../observed-values/kept-value';
import { observed } from '../../observed-values/observed';
import { readingOf, type AttemptReading } from '../../observed-values/provenance';
import { refuseNothingVerified, verifyingAttempt, type Check } from '../../observed-values/verification';
import { handedOver, vocabularyOf } from '../../observed-values/vocabulary';
import { namedArgument, type StepInput } from '../phrase-step';
import { isMadeByTheLibrary, type Callback } from './callbacks';

/** What a callback is handed of what was read at one attempt, bearing `should`. */
type Handing = (read: unknown, reading: AttemptReading) => unknown;

/** What a callback that verified nothing is told to do, which depends on whether its check stands without a callback. */
export const REMEDY = {
  ofAVerb: 'Call .should on what was observed, or remove the callback to check the presence alone.',
  ofACheckWithoutBareForm: 'Call .should on what was observed.',
  ofAReading: 'Call .should on what was read.',
  ofAResult: 'Call .should on the result.',
  ofWhatIsKept: 'Call .should on what the browser keeps.',
} as const;

/** The callback reads the whole of what the verb read. */
export function takingObservedThenNamed(code: Callback, source: string, remedy: string = REMEDY.ofAVerb): Callback {
  return handing(code, source, (read, reading) => observed(read, reading, vocabularyOf), remedy);
}

/** The callback reads the whole of what the library hands it over, each part of it or what carries it bearing `should`. */
export function takingHandedOverThenNamed(code: Callback, source: string): Callback {
  return handing(code, source, (read, reading) => handedOver(read, reading), REMEDY.ofAResult);
}

/** The callback reads what a browser keeps under one name, which may be nothing. */
export function takingKeptThenNamed(code: Callback, source: string): Callback {
  return handing(code, source, keptValue, REMEDY.ofWhatIsKept);
}

/**
 * The callback verifies what `reading` returned of the system at this round. Nothing else of the step verifies, so a
 * callback that calls no check fails, where it would pass on what it returns.
 */
export function readingThenVerifying(reading: Callback, code: Callback, system: { name: string }, leftUncalled: () => Error): Callback {
  const verifying = handing(code, system.name, (read, attempt) => handedOver(read, attempt), REMEDY.ofAReading);
  return async function (this: unknown, input: unknown): Promise<unknown> {
    const read: unknown = await reading.call(this, system, namedArgument(input as StepInput));
    if (typeof read === 'function') throw leftUncalled();
    return verifying.call(this, read, input);
  };
}

/**
 * The callback reads the one element on screen of an element declared as one, with the checks of its kind. None on
 * screen fails as `noneShown` says, and several are a declaration to make precise, which the state of the first
 * would not tell.
 */
export function takingTheOneElementThenNamed(code: Callback, source: string, element: Selector, noneShown: () => Error): Callback {
  const theOneElement: Handing = (read, reading) => {
    const found = read as readonly unknown[];
    if (found.length === 0) throw noneShown();
    refuseSeveralOnScreen(element, found);
    // A text or a number has no checks of its own: it is verified on the list that holds it.
    return isPartialRecord(found[0]) ? observed(found[0], reading, elementVocabulary(element.kind)) : observed(read, reading, vocabularyOf);
  };
  return handing(code, source, theOneElement, REMEDY.ofAVerb);
}

// A reading handed over as it is, a Map or a text for instance, bears no check a callback could call.
function bearsChecks(seen: unknown): boolean {
  return typeof seen === 'object' && seen !== null && Reflect.get(seen, 'should') !== undefined;
}

function handing(code: Callback, source: string, handed: Handing, remedy: string): Callback {
  return async function (this: unknown, read: unknown, input: unknown): Promise<unknown> {
    // A new reading at each round: a value kept from an earlier round is not what this one read.
    const reading = readingOf(source);
    const seen = handed(read, reading);
    const { returned, checks } = await verifyingAttempt(reading, () => code.call(this, seen, namedArgument(input as StepInput)));
    if (!isMadeByTheLibrary(code)) {
      if (bearsChecks(seen)) refuseNothingVerified(checks, reading, remedy);
      entriesRead.report(read, entriesReadBy(checks, read));
      if (readNothing(read, checks)) noteEmptinessRead();
    }
    const kept = elementsKeptBy(checks, read);
    if (kept.length > 0) assertionEvidence.report(read, [...new Set(kept)]);
    return returned;
  };
}

// Rows kept out by a filter are no emptiness of the page: it drew the others.
function readNothing(read: unknown, checks: readonly Check[]): boolean {
  return checks.length > 0 && Array.isArray(read) && read.length === 0;
}

// The replay marks rows of the reading: a check on a part of a row points at none of them.
function elementsKeptBy(checks: readonly Check[], read: unknown): readonly unknown[] {
  const rows: readonly unknown[] = Array.isArray(read) ? read : [];
  return checks.flatMap((check) => check.evidence ?? []).filter((element) => rows.includes(element));
}

/**
 * The entries of the reading the checks stood on, in the order of the reading. Which entries a computed value or a
 * function of the author looked at is unknown, and a part of an entry is no entry: the whole reading is then read,
 * rather than an entry denounced on a guess.
 */
function entriesReadBy(checks: readonly Check[], read: unknown): EntriesRead {
  if (!Array.isArray(read)) return 'all';
  const stoodOn = new Set<unknown>();
  for (const { provenance, elementsRead: elements } of checks) {
    if (elements === undefined || provenance.nature !== 'selection' || !elements.every((element) => read.includes(element))) return 'all';
    for (const element of elements) stoodOn.add(element);
  }
  return stoodOn.size === read.length ? 'all' : read.filter((entry) => stoodOn.has(entry));
}
