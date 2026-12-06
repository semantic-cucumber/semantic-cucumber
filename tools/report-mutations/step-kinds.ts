import { OPERATIONS_BY_KEYWORD, writtenNameOf, type Keyword, type KeywordOperation, type SemanticOperation, type WrittenName } from '../../packages/cucumber/src/vocabulary/steps/convention';
import {
  caseLost,
  newHoleShownFor,
  newOtherReactionShownFor,
  noUncalledStubShownFor,
  runOf,
  stepKindShown,
  triggeredByAnEvent,
  uncalledStubShownFor,
  type ScenarioInReport,
  type Verdict,
} from './expectations';
import type { StepMutation } from './scenario-mutation';

/** The kind of a step, as the lib declares it: `Then.SideEffect`. */
export interface StepKind {
  readonly keyword: Keyword;
  readonly operation: SemanticOperation;
}

export const ROLE_OF_KEYWORD: Readonly<Record<Keyword, string>> = { Given: 'context', When: 'action', Then: 'outcome' };

export const KEYWORDS = Object.keys(OPERATIONS_BY_KEYWORD) as Keyword[];

export interface StepPlace {
  readonly after?: string;
}

type ByOperation<K extends Keyword, Result> = { readonly [Operation in KeywordOperation<K> as WrittenName<Operation>]: (step: string, place?: StepPlace) => Result };

/** A step named by its text alone, or by its kind first: `without('…')`, `without.Then.SideEffect('…')`. */
export type StepSelector<Result> = ((step: string, place?: StepPlace) => Result) & { readonly [K in Keyword]: ByOperation<K, Result> };

export function stepSelector<Result>(select: (step: string, kind: StepKind | undefined, place: StepPlace) => Result): StepSelector<Result> {
  const selector = (step: string, place: StepPlace = {}) => select(step, undefined, place);
  for (const keyword of KEYWORDS) {
    const byOperation = Object.fromEntries(
      OPERATIONS_BY_KEYWORD[keyword].map((operation) => [writtenNameOf(operation), (step: string, place: StepPlace = {}) => select(step, { keyword, operation }, place)]),
    );
    Object.defineProperty(selector, keyword, { value: byOperation, enumerable: true });
  }
  return selector as StepSelector<Result>;
}

/** Every step of a kind across the suite: `sweep.without.Then.SideEffect()`. */
export type KindSweep<Result> = { readonly [K in Keyword]: { readonly [Operation in KeywordOperation<K> as WrittenName<Operation>]: () => Result } };

export function kindSweep<Result>(sweep: (kind: StepKind) => Result): KindSweep<Result> {
  return Object.fromEntries(
    KEYWORDS.map((keyword) => [keyword, Object.fromEntries(OPERATIONS_BY_KEYWORD[keyword].map((operation) => [writtenNameOf(operation), () => sweep({ keyword, operation })]))]),
  ) as KindSweep<Result>;
}

/** A mutation that said the kind of its step. */
export type TypedMutation = StepMutation & { readonly stepKind: StepKind };

export interface DeducedCheck {
  readonly label: string;
  readonly judge: (mutant: ScenarioInReport, control: ScenarioInReport) => Verdict;
}

const WRITES_OBSERVED = new Set(['Fact']);

/**
 * What a typed mutation implies the report shows, beside the check that its step is of that kind. Read from the
 * scenarios as the run saw them, so that the systems are those the lib resolved, not guessed from the text.
 */
export function deducedChecks(mutation: TypedMutation): DeducedCheck[] {
  const { keyword, operation } = mutation.stepKind;
  const role = ROLE_OF_KEYWORD[keyword];
  const text = stepText(mutation.step);
  const kind = `${keyword}.${writtenNameOf(operation)}`;

  if (mutation.kind === 'without') {
    const isOfKind: DeducedCheck = { label: `removes a ${kind}`, judge: (_mutant, control) => stepKindShown(control, text, operation, role) };
    if (keyword === 'Then' && WRITES_OBSERVED.has(operation)) {
      return [isOfKind, { label: `shows the effect "${text}" asserted as unasserted, which its control does not`, judge: (mutant, control) => effectsOfStep(mutant, control, text) }];
    }
    if (keyword === 'Then' && operation === 'HttpStatus') {
      return [isOfKind, { label: 'no longer covers the case its control covers', judge: (mutant, control) => caseLost(mutant, control) }];
    }
    return [isOfKind, nothingDeduced(kind, 'removing')];
  }

  if (mutation.kind === 'adding') {
    const isOfKind: DeducedCheck = { label: `adds a ${kind}`, judge: (mutant) => stepKindShown(mutant, text, operation, role) };
    if (keyword === 'Given' && operation === 'State') {
      return [isOfKind, { label: `shows the stub posed by "${text}" uncalled, which its control does not`, judge: (mutant, control) => uncalledStubsOfStep(mutant, control, text) }];
    }
    return [isOfKind, nothingDeduced(kind, 'adding')];
  }

  return [{ label: `replaces a ${kind}`, judge: (_mutant, control) => stepKindShown(control, text, operation, role) }, nothingDeduced(kind, 'replacing')];
}

/** A hole in a scenario an actor plays; another reaction of the event in one an event triggers, never blamed. */
function effectsOfStep(mutant: ScenarioInReport, control: ScenarioInReport, text: string): Verdict {
  const systems = systemsOfStep(control, text);
  if (systems.length === 0) return `The step "${text}" asserts an absence or touches no system: removing it leaves nothing to see. Write the expectation, or remove another step.`;
  const shown = triggeredByAnEvent(control) ? newOtherReactionShownFor : newHoleShownFor;
  for (const system of systems) {
    const verdict = shown(mutant, control, system);
    if (verdict !== undefined) return verdict;
  }
  return undefined;
}

function uncalledStubsOfStep(mutant: ScenarioInReport, control: ScenarioInReport, text: string): Verdict {
  const stubs = systemsOfStep(mutant, text, 'partner');
  if (stubs.length === 0) return `The step "${text}" poses no stub of a partner: nothing to deduce. Write the expectation.`;
  for (const stub of stubs) {
    const verdict = uncalledStubShownFor(mutant, stub) ?? noUncalledStubShownFor(control, stub);
    if (verdict !== undefined) return verdict;
  }
  return undefined;
}

function systemsOfStep(subject: ScenarioInReport, text: string, family?: string): string[] {
  const step = runOf(subject).entry.gherkin.find((candidate) => candidate.text === text);
  return (step?.systems ?? [])
    .filter((system) => system.absent !== true && system.mentioned !== true && (family === undefined || system.family === family))
    .map((system) => system.key);
}

function nothingDeduced(kind: string, gesture: string): DeducedCheck {
  return { label: `has an expectation`, judge: () => `Nothing can be deduced from ${gesture} a ${kind}: write the expectation.` };
}

/** The text of a step, without the keyword the author may have written. */
export function stepText(step: string): string {
  return step.replace(/^(Given|When|Then|And|But)\s+/, '');
}
