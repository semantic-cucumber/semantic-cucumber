import { type Repetition } from '../../fact-checks/effects';
import { retrying, type Throughout, type Within } from '@semantic-cucumber/system';
import { isThroughout, isWithin, optionalBrowserDriver, sustaining } from '@semantic-cucumber/system/internal';
import { PhraseStep } from '../phrase-step';
import { type StepOptions } from './phrase-chains';

export function takeBudget(passed: unknown[]): number | undefined {
  const marker = passed.findIndex(isWithin);
  if (marker === -1) return undefined;
  return (passed.splice(marker, 1)[0] as Within).retryFor;
}

/**
 * Without it a budget longer than Cucumber's timeout would never play out: the step would be killed first
 * (a real suite lived with a global `setDefaultTimeout` of 30 s to serve 5). The margin pays for the last
 * round — reading the system again, writing the diagnosis — once the budget is spent.
 */
export function withTimeFor(options: StepOptions | undefined, lasts: number | undefined): StepOptions | undefined {
  if (lasts === undefined || options?.timeout !== undefined) return options;
  return { ...options, timeout: lasts + LAST_ROUND_MARGIN };
}

export const LAST_ROUND_MARGIN = 5_000;

/**
 * Where a browser acts, Cucumber no longer bounds the step (a negative timeout): each gesture is bounded by the client,
 * whose error names its element, and the step by its pace (`gesture-pace.ts`). Read when the step runs: the infra is known.
 */
export function withTimeForGestures(options: StepOptions | undefined): StepOptions | undefined {
  if (options?.timeout !== undefined) return options;
  return Object.defineProperty({ ...options }, 'timeout', {
    enumerable: true,
    get: () => (optionalBrowserDriver()?.gestureTimeout === undefined ? undefined : UNBOUNDED_BY_CUCUMBER),
  });
}

const UNBOUNDED_BY_CUCUMBER = -1;

/**
 * A fact's checks come after its registration: Cucumber keeps the options object it was given and reads its timeout
 * when the step runs, by which time every check, and its budget, is known.
 */
export function withTimeOnceChecked(options: StepOptions | undefined, lasts: () => number | undefined): StepOptions {
  if (options?.timeout !== undefined) return options;
  return Object.defineProperty({ ...options }, 'timeout', {
    enumerable: true,
    get: () => {
      const budget = lasts();
      return budget === undefined ? undefined : budget + LAST_ROUND_MARGIN;
    },
  });
}

export function durationOf(budget: number | undefined, hold: Throughout | undefined): number | undefined {
  return budget ?? hold?.holdFor;
}

// `within` wins when both are given: contradictory, and either one describes a phrase.
export function repetitionOf(budget: number | undefined, hold: Throughout | undefined): Repetition | undefined {
  if (budget !== undefined) return (run) => retrying(run, budget);
  if (hold !== undefined) return (run) => sustaining(run, hold.holdFor, hold.pollEvery);
  return undefined;
}

export function takeHold(passed: unknown[]): Throughout | undefined {
  const marker = passed.findIndex(isThroughout);
  if (marker === -1) return undefined;
  return passed.splice(marker, 1)[0] as Throughout;
}

/** Cucumber's step options: a plain object of its keys only, so a system or a marker is never one. */
export function isStepOptions(value: unknown): value is StepOptions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.keys(value).every((key) => STEP_OPTION_KEYS.has(key));
}

const STEP_OPTION_KEYS: ReadonlySet<string> = new Set(['timeout', 'wrapperOptions']);

/** Cucumber's options, 2nd as in Cucumber: before what qualifies the phrase, so a label is never read in their place. */
export function takeStepOptions(passed: unknown[]): StepOptions | undefined {
  return isStepOptions(passed[1]) ? (passed.splice(1, 1)[0] as StepOptions) : undefined;
}

export function refuseMisplacedStepOptions(step: PhraseStep, passed: readonly unknown[]): void {
  if (!passed.slice(1).some(isStepOptions)) return;
  throw new Error(
    `${step.operation}('${step.phrase.source}', …): Cucumber's step options go 2nd, right after the phrase — ` +
      `${step.operation}('…', { timeout: 60_000 }, …).`,
  );
}
