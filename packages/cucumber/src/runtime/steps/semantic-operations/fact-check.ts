import { writtenNameOf } from '../../../vocabulary/steps/convention';
import { CHECK_VERBS, negationOf, type CheckVerb } from '../../../vocabulary/steps/fact-verbs';
import type { SemanticFamily } from '@semantic-cucumber/system';
import { assertNoChange, isImmediately, isThroughout, isWithin } from '@semantic-cucumber/system/internal';
import { entriesRead } from '../../fact-checks/entries-read';
import { dataOf } from '../../observed-values/read-only-view';
import { HIDDEN_MARKER, isAssertMarker, NONE_MARKER, VISIBLE_MARKER } from '../../fact-checks/row-match';
import { appearancesOf, departuresOf, noteChangeCheckedOn } from '../../fact-checks/screen-occurrences';
import { requiringShownAtStart } from './disappearance';
import { LegacyFallback, type LegacyCode } from '../legacy';
import { PhraseStep, type StepBody } from '../phrase-step';
import { noteCheckTarget, noteFacetTarget } from '../noted-targets';
import { FactFacets } from '../../fact-checks/facets';
import { FactChecks } from '../../fact-checks/fact-checks';
import { isKeptByTheBrowser } from '../../fact-checks/kept-by-the-browser';
import { type Anchor, ANCHOR_BUDGET_MS, isOnceShown, waitForAnchor } from '../../front/once';
import { type Callback, madeByTheLibrary, refusePositionalCallback, systemThenNamed } from './callbacks';
import { refusePageElement, type ChangeGenre, facetOf, isPageElement, refuseNotTheWholePlace, requireFamily, requireOnScreen, VERBS_ON_STORED_DATA } from './fact-verbs';
import { notingReadIn, observingEffect, observingKeptChange, observingState } from './observing';
import { type EffectDependencies } from './operation-dependencies';
import { type FactChain, type FactCheckChain, type FactOperation } from './phrase-chains';
import { refuseUnheldTarget, refuseMessageSystem, checkOf, nameOf, requireSystemNamed } from './refusals';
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
      noteFacetTarget(step, operation, system);
      refuseUnheldTarget(step, `${step.operation}('${step.phrase.source}').applyIn(${named.name}, …)`, system);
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
  const negations: Record<string, unknown> = {};
  const checking =
    (noted: CheckVerb, written: string, record: VerbRecord) =>
    (target: unknown, ...rest: unknown[]) => {
      noteCheckTarget(step, noted, target, lastCallbackOf(rest));
      record(recorder, written, target, rest);
      refuseUnheldTarget(step, `${checkOf(step, written)}(${nameOf(target)}, …)`, target);
      return chain;
    };
  for (const verb of CHECK_VERBS) {
    const record = FACT_CHECK_VERBS[verb];
    if (record !== undefined) chain[verb] = checking(verb, verb, record);
    const negated = NEGATED_CHECK_VERBS[verb];
    if (negated !== undefined) negations[verb] = checking(negationOf(verb) ?? verb, `not.${verb}`, negated);
  }
  chain['not'] = negations;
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

const FACT_CHECK_VERBS: Readonly<Partial<Record<CheckVerb, VerbRecord>>> = {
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
const NEGATED_CHECK_VERBS: Readonly<Partial<Record<CheckVerb, VerbRecord>>> = {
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
    if (absent) return this.hiding(verb, element, target, rest);
    this.showingAt(verb, element, target, rest);
  }

  private showingAt(verb: string, element: unknown, target: unknown, rest: readonly unknown[]): void {
    if (rest.some(isOnceShown)) refuseBudgetBesideAnchor(this.step, verb, target, rest);
    const read = rest.filter((value) => !isOnceShown(value));
    const checked = read.some((value) => typeof value === 'function' || isAssertMarker(value)) ? read : [...read, VISIBLE_MARKER];
    this.addScreenState(verb, element, target, rest, checked);
  }

  private hiding(verb: string, element: unknown, target: unknown, rest: readonly unknown[]): void {
    if (rest.some((value) => typeof value === 'function')) throw nothingToCheckWhenHidden(this.step, nameOf(target));
    refuseUnsaidMoment(this.step, target, rest);
    const read = rest.filter((value) => !isImmediately(value) && !isOnceShown(value));
    this.addScreenState(verb, element, target, rest, [...read, HIDDEN_MARKER]);
  }

  /** What the screen shows at the check, read once the anchor came when `once.shown` names one. */
  private addScreenState(verb: string, element: unknown, target: unknown, rest: readonly unknown[], checked: unknown[]): void {
    const [onceShown] = rest.filter(isOnceShown);
    const anchor = onceShown === undefined ? undefined : this.anchorOf(verb, target, onceShown.onceShown);
    this.add(verb, element, checked, (passed) => {
      const body = observingEffect(this.step, verb, passed, this.effects, 'state', anchor !== undefined);
      return anchor === undefined ? body : this.afterAnchor(anchor, body);
    });
  }

  private anchorOf(verb: string, target: unknown, element: object): Anchor {
    const written = `${verb}(${nameOf(target)}, once.shown(${nameOf(element)}))`;
    if (element === target) throw new Error(`${checkOf(this.step, written)}: an element cannot be its own anchor. Name one the page draws with it.`);
    refuseUnheldTarget(this.step, checkOf(this.step, written), element);
    const change = this.changeOf(verb, element);
    return { name: nameOf(element), element: element as Anchor['element'], change: change as Anchor['change'] };
  }

  /** What `.appears` would measure on it. */
  private changeOf(verb: string, element: object): object {
    if (readsAsItStands(element)) {
      requireOnScreen(this.step, verb, element);
      return appearancesOf(element as Parameters<typeof appearancesOf>[0]);
    }
    // Refused here rather than after the wait: without a `When`, what it shows now is all there is to wait for.
    this.shownNowBy(verb, element);
    noteChangeCheckedOn(element);
    return element;
  }

  private afterAnchor(anchor: Anchor, body: Body): Body {
    const effects = this.effects;
    if (effects === undefined) return body;
    effects.effects.recordAwaited({ pattern: this.step.phrase.source as never, system: anchor.change });
    const read = body.code as (this: unknown, input: unknown) => unknown;
    const code = async function (this: unknown, input: unknown): Promise<unknown> {
      await waitForAnchor(anchor, effects.observation);
      return read.call(this, input);
    };
    return { code: code as Body['code'], lasts: ANCHOR_BUDGET_MS };
  }

  private shownNowBy(verb: string, journal: unknown): unknown {
    requireFamily(this.step, verb, journal, 'shown');
    const visible = (journal as { visible?: unknown }).visible;
    if (visible === undefined) throw new Error(`${checkOf(this.step, verb)}(${nameOf(journal)}, …): "${nameOf(journal)}" cannot say what it shows now.`);
    return visible;
  }

  holding(target: unknown, rest: readonly unknown[]): void {
    refusePageElement(this.step, target);
    refuseMessageSystem(this.step, target);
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
    const hasCallback = rest.some((value) => typeof value === 'function');
    if (!hasCallback && VERBS_ON_STORED_DATA.has(verb)) throw contentLeftUnsaid(this.step, verb, placeOf(target), rest);
    this.checks.add({
      system: nameOf(target),
      check: body.code,
      ...(body.lasts === undefined ? {} : { lasts: body.lasts }),
      writtenAs: `.${verb}(${placeOf(target)}`,
      hasCallback,
    });
  }
}

function lastCallbackOf(rest: readonly unknown[]): ((...args: never[]) => unknown) | undefined {
  return rest.filter((value): value is (...args: never[]) => unknown => typeof value === 'function').at(-1);
}

function contentLeftUnsaid(step: PhraseStep, verb: string, place: string, rest: readonly unknown[]): Error {
  const window = rest.some(isWithin) ? ' within(…),' : '';
  return new Error(
    `${checkOf(step, verb)}(${place}) says that something moved, not what it holds. ` +
      `Write .${verb}(${place},${window} (observed) => observed.should.…).`,
  );
}

function nothingToCheckWhenHidden(step: PhraseStep, element: string): Error {
  return new Error(
    `${step.operation}('${step.phrase.source}').not.shown(${element}, …): what is not shown has nothing to check: ` +
      `write .not.shown(${element}, immediately()), or .shown(${element}, (shown) => …) to read what it shows.`,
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
    // night-review:start message-rename
    `${step.operation}('${step.phrase.source}').${verb}(${nameOf(observable)}, …) says when to read: immediately() when the ` +
      "effect, if any, would already be there (a call made before the service answers), throughout('3s') when it may arrive " +
      `later (a bus, a message consumed, a browser's request).${rest.some(isWithin) ? ' Under within, an absence passes at the first round.' : ''}`,
    // night-review:end
  );
}

function refuseBudgetBesideAnchor(step: PhraseStep, verb: string, element: unknown, rest: readonly unknown[]): void {
  if (!rest.some((value) => isWithin(value) || isThroughout(value))) return;
  throw new Error(`${checkOf(step, verb)}(${nameOf(element)}, …): once.shown reads once the anchor has come, so it takes no within nor throughout.`);
}

/** A screen not drawn yet shows nothing: under `within`, or said nothing of, an absence passed before the page came. */
function refuseUnsaidMoment(step: PhraseStep, element: unknown, rest: readonly unknown[]): void {
  const moments = rest.filter((value) => isImmediately(value) || isThroughout(value) || isOnceShown(value));
  if (moments.length === 1 && !rest.some(isWithin)) return;
  const name = nameOf(element);
  throw new Error(
    // ai-review:start absence-on-screen
    `${step.operation}('${step.phrase.source}').not.shown(${name}, …) says when to read, by one of once.shown(element) when the ` +
      "page draws something as it gets ready, throughout('2s') when the element must not show during that time, immediately() " +
      `when it would already be shown. To wait for it to go, write .disappears(${name}, within('5s')).` +
      `${rest.some(isWithin) ? ' Under within, an absence passes at the first read.' : ''}`,
    // ai-review:end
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
