import { writtenNameOf } from '../../../vocabulary/steps/convention';
import type { SemanticFamily } from '@semantic-cucumber/system';
import { assertNoChange, isImmediately, isThroughout, isWithin } from '@semantic-cucumber/system/internal';
import { entriesRead } from '../../fact-checks/entries-read';
import { dataOf } from '../../observed-values/read-only-view';
import { HIDDEN_MARKER, isAssertMarker, NONE_MARKER, VISIBLE_MARKER } from '../../fact-checks/row-match';
import { appearancesOf, departuresOf, noteChangeCheckedOn } from '../../fact-checks/screen-occurrences';
import { requiringShownAtStart } from './disappearance';
import { LegacyFallback, type LegacyCode } from '../legacy';
import { PhraseStep, type StepBody } from '../phrase-step';
import { FactFacets } from '../../fact-checks/facets';
import { FactChecks } from '../../fact-checks/fact-checks';
import { isKeptByTheBrowser } from '../../fact-checks/kept-by-the-browser';
import { type Callback, madeByTheLibrary, refusePositionalCallback, systemThenNamed } from './callbacks';
import { type ChangeGenre, facetOf, isPageElement, refuseNotTheWholePlace, requireFamily, requireOnScreen } from './fact-verbs';
import { notingReadIn, observingEffect, observingKeptChange, observingState } from './observing';
import { type EffectDependencies } from './operation-dependencies';
import { type FactChain, type FactCheckChain, type FactOperation } from './phrase-chains';
import { checkOf, nameOf, requireSystemNamed } from './refusals';
import { type Body } from './step-body';
import { isStepOptions } from './step-options';

/** `.applyIn(system, (system, { … }) => …)`: the facets are collected once the step is registered, before any scenario. */
export function applyingIn(
  facets: FactFacets,
  step: PhraseStep,
  operation: FactOperation,
  effects: EffectDependencies | undefined,
  fallback: LegacyFallback,
): FactChain<string> {
  const chain: FactChain<string> = {
    applyIn(system, code) {
      const named = requireSystemNamed(system, operation, `The first argument of ${writtenNameOf(operation)}(…).applyIn`);
      if (typeof code !== 'function') {
        throw new Error(`${step.operation}('${step.phrase.source}').applyIn(${named.name}, …) expects a callback: (system, { … }) => ….`);
      }
      refusePositionalCallback(code as Callback, step.phrase.source, 2, `${writtenNameOf(operation)} facet in "${named.name}"`);
      effects?.effects.mention(named.name);
      facets.add({ system: named.name, apply: notingReadIn(named, effects)(systemThenNamed(code as Callback, named)) as StepBody });
      return chain;
    },
    forLegacyScenarios: (code) => fallback.declare(code),
  };
  return chain;
}

/**
 * Each verb builds its check from the body the former head built, given the phrase, its target and its arguments as
 * that head received them: the builder takes out what it reads, and anything left is refused.
 */
export function checkingFact(
  checks: FactChecks,
  step: PhraseStep,
  effects: EffectDependencies | undefined,
  fallback: LegacyFallback,
): FactCheckChain<string> {
  const recorder = new FactCheckRecorder(checks, step, effects);
  const chain: Record<string, unknown> = {};
  for (const [verb, record] of Object.entries(FACT_CHECK_VERBS)) {
    chain[verb] = (target: unknown, ...rest: unknown[]) => {
      record(recorder, verb, target, rest);
      return chain;
    };
  }
  chain['not'] = Object.fromEntries(
    Object.entries(NEGATED_CHECK_VERBS).map(([verb, record]) => [
      verb,
      (target: unknown, ...rest: unknown[]) => {
        record(recorder, `not.${verb}`, target, rest);
        return chain;
      },
    ]),
  );
  chain['forLegacyScenarios'] = (code: LegacyCode) => fallback.declare(code);
  return chain as unknown as FactCheckChain<string>;
}

type VerbRecord = (recorder: FactCheckRecorder, verb: string, target: unknown, rest: readonly unknown[]) => void;

const wholePlace =
  (absent: boolean): VerbRecord =>
  (recorder, verb, target, rest) =>
    recorder.wholePlaceChange(verb, target, rest, absent);

const facetChange =
  (genre: ChangeGenre, absent: boolean): VerbRecord =>
  (recorder, verb, target, rest) =>
    recorder.facetChange(verb, genre, target, rest, absent);

const ofFamily =
  (family: SemanticFamily, absent: boolean): VerbRecord =>
  (recorder, verb, target, rest) =>
    recorder.ofFamily(verb, family, target, rest, absent);

const FACT_CHECK_VERBS: Readonly<Record<string, VerbRecord>> = {
  changedIn: wholePlace(false),
  createdIn: facetChange('created', false),
  updatedIn: facetChange('updated', false),
  removedFrom: facetChange('removed', false),
  requested: ofFamily('call', false),
  sent: ofFamily('message', false),
  shown: (recorder, verb, target, rest) => recorder.showing(verb, target, rest, false),
  holdsIn: (recorder, _verb, target, rest) => recorder.holding(target, rest),
  appears: (recorder, verb, target, rest) => recorder.appearing(verb, target, rest, false),
  disappears: (recorder, verb, target, rest) => recorder.disappearing(verb, target, rest, false),
};

/** `.not` before a verb: the absence of what the verb says, its parameters those of an absence. */
const NEGATED_CHECK_VERBS: Readonly<Record<string, VerbRecord>> = {
  changedIn: wholePlace(true),
  createdIn: facetChange('created', true),
  updatedIn: facetChange('updated', true),
  removedFrom: facetChange('removed', true),
  requested: ofFamily('call', true),
  sent: ofFamily('message', true),
  appears: (recorder, verb, target, rest) => recorder.appearing(verb, target, rest, true),
  disappears: (recorder, verb, target, rest) => recorder.disappearing(verb, target, rest, true),
  shown: (recorder, verb, target, rest) => recorder.showing(verb, target, rest, true),
};

/** Records each check a fact's chain declares, refused at once when it is written wrong. */
class FactCheckRecorder {
  constructor(
    private readonly checks: FactChecks,
    private readonly step: PhraseStep,
    private readonly effects: EffectDependencies | undefined,
  ) {}

  wholePlaceChange(verb: string, observable: unknown, rest: readonly unknown[], absent: boolean): void {
    if (isKeptByTheBrowser(observable)) return this.keptChange(verb, observable, rest, absent);
    refuseReadNow(this.step, verb, observable);
    refuseNotTheWholePlace(this.step, verb, observable);
    this.effect(verb, observable, rest, absent);
  }

  private keptChange(verb: string, kept: { readonly name: string }, rest: readonly unknown[], absent: boolean): void {
    if (absent) {
      refuseUnsaidBudget(this.step, verb, kept, rest);
      if (rest.some((value) => typeof value === 'function')) throw nothingToSetAside(this.step, verb, kept.name);
    } else if (rest.some(isThroughout)) throw presenceWithin(this.step, verb);
    const read = absent ? rest.filter((value) => !isImmediately(value)) : rest;
    this.add(verb, kept, read, (passed) => observingKeptChange(this.step, verb, passed, this.effects, absent));
  }

  facetChange(verb: string, genre: ChangeGenre, table: unknown, rest: readonly unknown[], absent: boolean): void {
    if (isKeptByTheBrowser(table)) throw changesAsAWhole(this.step, verb, table.name);
    requireFamily(this.step, verb, table, 'stored');
    this.effect(verb, facetOf(this.step, verb, genre, table), rest, absent);
  }

  ofFamily(verb: string, family: SemanticFamily, target: unknown, rest: readonly unknown[], absent: boolean): void {
    requireFamily(this.step, verb, target, family);
    this.effect(verb, target, rest, absent);
  }

  /** A journal notes what appeared; an element read as it stands is compared with what it showed when the When began. */
  appearing(verb: string, target: unknown, rest: readonly unknown[], absent: boolean): void {
    if (readsAsItStands(target)) {
      requireOnScreen(this.step, verb, target);
      this.effect(verb, appearancesOf(target as Parameters<typeof appearancesOf>[0]), rest, absent);
      return;
    }
    requireFamily(this.step, verb, target, 'shown');
    noteChangeCheckedOn(target as object);
    this.effect(verb, target, rest, absent);
  }

  /** What was shown when the When began, gone at the check: a journal by what it shows now. */
  disappearing(verb: string, target: unknown, rest: readonly unknown[], absent: boolean): void {
    if (readsAsItStands(target)) requireOnScreen(this.step, verb, target);
    else requireFamily(this.step, verb, target, 'shown');
    const onScreen = departuresOf(target as Parameters<typeof departuresOf>[0]);
    this.effect(verb, onScreen, requiringShownAtStart(this.step, verb, nameOf(target), rest, absent), absent);
  }

  /** What the screen shows at the check, a state: the element visible, or under `.not` not visible; a journal by what it shows now. */
  showing(verb: string, target: unknown, rest: readonly unknown[], absent: boolean): void {
    if (readsAsItStands(target)) requireOnScreen(this.step, verb, target);
    const element = readsAsItStands(target) ? target : this.shownNowBy(verb, target);
    if (absent && rest.some((value) => typeof value === 'function')) throw nothingToCheckWhenHidden(this.step, nameOf(target));
    const checked = absent ? [...rest.filter((value) => !isImmediately(value)), HIDDEN_MARKER] : rest.some((value) => typeof value === 'function' || isAssertMarker(value)) ? rest : [...rest, VISIBLE_MARKER];
    this.add(verb, element, checked, (passed) => observingEffect(this.step, verb, passed, this.effects, 'state'));
  }

  private shownNowBy(verb: string, journal: unknown): unknown {
    requireFamily(this.step, verb, journal, 'shown');
    const visible = (journal as { visible?: unknown }).visible;
    if (visible === undefined) throw new Error(`${checkOf(this.step, verb)}(${nameOf(journal)}, …): "${nameOf(journal)}" cannot say what it shows now.`);
    return visible;
  }

  holding(target: unknown, rest: readonly unknown[]): void {
    if (!readsAsItStands(target)) return this.add('holdsIn', target, rest, (passed) => observingState(this.step, passed, this.effects));
    if (rest.filter((given) => typeof given === 'function').length > 1) throw readByTheLibrary(this.step, nameOf(target));
    this.add('holdsIn', target, rest, (passed) => observingEffect(this.step, 'holdsIn', passed, this.effects, 'state'));
  }

  private effect(verb: string, observable: unknown, rest: readonly unknown[], absent: boolean): void {
    if (absent) this.absence(verb, observable, rest);
    else this.presence(verb, observable, rest);
  }

  private presence(verb: string, observable: unknown, rest: readonly unknown[]): void {
    if (rest.some(isThroughout)) throw presenceWithin(this.step, verb);
    this.add(verb, observable, rest, (passed) => observingEffect(this.step, verb, passed, this.effects));
  }

  private absence(verb: string, observable: unknown, rest: readonly unknown[]): void {
    refuseUnsaidBudget(this.step, verb, observable, rest);
    const [filter] = rest.filter((value) => typeof value === 'function') as Callback[];
    const read = rest.filter((value) => !isImmediately(value) && value !== filter);
    const kept = filter === undefined ? NONE_MARKER : nothingKeptBy(this.step, verb, filter);
    this.add(verb, observable, [...read, kept], (passed) => observingEffect(this.step, verb, passed, this.effects));
  }

  private add(verb: string, target: unknown, rest: readonly unknown[], build: (passed: unknown[]) => Body): void {
    if (rest.some(isStepOptions)) throw optionsInTheHead(this.step, verb);
    const passed = [this.step.phrase.source, target, ...rest];
    const body = build(passed);
    if (passed.length > 1) throw unexpectedArguments(this.step, verb, passed.slice(1));
    this.checks.add({
      system: nameOf(target),
      check: body.code,
      ...(body.lasts === undefined ? {} : { lasts: body.lasts }),
      writtenAs: `.${verb}(${placeOf(target)}`,
      hasCallback: rest.some((value) => typeof value === 'function'),
    });
  }
}

function nothingToCheckWhenHidden(step: PhraseStep, element: string): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').not.shown(${element}, …): what is not shown has nothing to check: ` +
      `write .not.shown(${element}) alone, or .shown(${element}, (shown) => …) to read what it shows.`,
  );
}

/** Cucumber's options qualify the phrase: they go with it, in the head. */
function optionsInTheHead(step: PhraseStep, verb: string): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').${verb}(…): Cucumber's step options go in the head: ` +
      `${step.operation}('${step.phrase.source}', { timeout: 60_000 }).`,
  );
}

function readsPresent(value: unknown): boolean {
  return (value as { readsPresent?: unknown } | null)?.readsPresent === true;
}

/** What a `.holdsIn` hands its callback as it stands at the check: what the screen shows, what the browser keeps. */
function readsAsItStands(value: unknown): boolean {
  return readsPresent(value) || isKeptByTheBrowser(value);
}

function nothingToSetAside(step: PhraseStep, verb: string, name: string): Error {
  return new Error(
    `${checkOf(step, verb)}(${name}, …): "${name}" keeps one value, so nothing of its change can be set aside. ` +
      `Write .${verb}(${name}, immediately()) when the write, if any, would already be there, or throughout('3s') when it may come later.`,
  );
}

function changesAsAWhole(step: PhraseStep, verb: string, name: string): Error {
  return new Error(
    `${checkOf(step, verb)}(${name}, …): "${name}" keeps one value, which changes as a whole. ` +
      `Write .${verb.startsWith('not.') ? 'not.changedIn' : 'changedIn'}(${name}, …): its callback reads what the browser keeps now.`,
  );
}

/** A snapshot's mark freezes nothing: a `.changedIn` on it would pass for a section already shown before the act. */
function refuseReadNow(step: PhraseStep, verb: string, observable: unknown): void {
  if (!readsPresent(observable)) return;
  const name = nameOf(observable);
  const head = `${step.operation}('${step.phrase.source}').${verb}(${name}, …): "${name}"`;
  if (!isPageElement(observable)) {
    throw new Error(`${head} reads what the browser holds now, so nothing of it can be said to have changed. Write .holdsIn(${name}, …): what it holds at the check.`);
  }
  throw new Error(
    `${head} reads what is shown now, ` +
      'its mark freezes nothing, so nothing it shows can be said to have changed. Write .shown(…): what it shows at the check, or .appears(…) and .disappears(…): what changed on it.',
  );
}

/**
 * An absence read too early goes green, and nothing shows it: whether the effect would already be there is known to
 * the application, never to the library, so the developer writes when to read. Under `within` it would pass at once.
 */
function refuseUnsaidBudget(step: PhraseStep, verb: string, observable: unknown, rest: readonly unknown[]): void {
  if (!rest.some(isWithin) && rest.some((value) => isImmediately(value) || isThroughout(value))) return;
  throw new Error(
    `${step.operation}('${step.phrase.source}').${verb}(${nameOf(observable)}, …) says when to read: immediately() when the ` +
      "effect, if any, would already be there (a call made before the service answers), throughout('3s') when it may arrive " +
      `later (a bus, an event consumed, a browser's request).${rest.some(isWithin) ? ' Under within, an absence passes at the first round.' : ''}`,
  );
}

/** The filter of an absence: what it keeps of what changed must stay empty. */
function nothingKeptBy(step: PhraseStep, verb: string, filter: Callback): Callback {
  refusePositionalCallback(filter, step.phrase.source, 2, `${verb} filter`);
  return madeByTheLibrary(function (this: unknown, delta: unknown, named: unknown): void {
    const kept: unknown = filter.call(this, delta, named);
    // Counted as nothing, an undefined would make the absence true whatever happened.
    if (kept === undefined) throw filterReturnedNothing(step, verb);
    assertNoChange(kept);
    // The absence holds for what the filter kept: what it set aside, no phrase verified.
    entriesRead.report(delta, keptEntriesOf(dataOf(delta), dataOf(kept)));
  });
}

// Handed a view of the delta, the filter keeps views: their data are the entries the observation knows.
function keptEntriesOf(delta: unknown, kept: unknown): readonly unknown[] | 'all' {
  return Array.isArray(delta) && Array.isArray(kept) && kept.every((entry) => delta.includes(entry)) ? kept : 'all';
}

function filterReturnedNothing(step: PhraseStep, verb: string): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').${verb}(…, filter): the filter returned nothing, so the absence could never fail. ` +
      'A filter written with braces needs its return: (rows) => { return rows.filter(…); }.',
  );
}

function presenceWithin(step: PhraseStep, verb: string): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').${verb}(…, throughout(…)): a presence held over a window fails at the first ` +
      "round if the effect is not there yet. Give it time with within('5s').",
  );
}

/** The place a check names, without the facet its verb reads: `ordersDb.tables.orderLines`, not `….created`. */
function placeOf(target: unknown): string {
  return nameOf(target).replace(/\.(created|updated|removed)$/, '');
}

function readByTheLibrary(step: PhraseStep, name: string): Error {
  return new Error(
    `${checkOf(step, 'holdsIn')}(${name}, …): the library reads "${name}" itself, so its check takes one callback, which receives what was read.`,
  );
}

function unexpectedArguments(step: PhraseStep, verb: string, left: readonly unknown[]): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').${verb}(…) received arguments it does not read: ${left.map((value) => typeof value).join(', ')}.`,
  );
}
