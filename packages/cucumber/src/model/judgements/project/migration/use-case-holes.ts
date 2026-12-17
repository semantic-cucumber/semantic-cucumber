import { runKeyOf } from '../../../../vocabulary/scenario-identity';
import type { Execution, ObservedEffect, ScenarioRun, SilentEffect } from '../../../facts/run/execution';
import type { GherkinStep } from '../../../scenario-model';
import { changedPartOf, type MeasuredChange } from '../outputs/operation-output';
import { unverifiedEffectsOf } from './unverified-effects';

interface HoleScenario {
  readonly key?: string;
  readonly feature: string;
  readonly scenario: string;
  readonly label?: string;
  readonly actions?: readonly string[];
  readonly outcomes?: readonly string[];
  readonly gherkin?: readonly Pick<GherkinStep, 'role' | 'systems' | 'expectsRefusal' | 'businessRefusal'>[];
}

export interface HoleProducer {
  readonly scenario: string;
  readonly label?: string;
  readonly feature: string;
}

export type HoleEffect = (SilentEffect | ObservedEffect) & { readonly example: HoleProducer; readonly producers: readonly HoleProducer[] };

export interface UseCaseHoles {
  readonly action: string;
  readonly gaps: readonly HoleEffect[];
}

/** The holes of each use case: an effect its scenarios produce that none of them reads in full, the use cases with the most first. */
export function useCaseHolesOf(scenarios: readonly HoleScenario[], execution: Pick<Execution, 'byScenario'> | null): UseCaseHoles[] {
  const runOf = (scenario: HoleScenario) => execution?.byScenario[runKeyOf(scenario)];
  const producerOf = (scenario: HoleScenario): HoleProducer => ({ scenario: scenario.scenario, label: scenario.label, feature: scenario.feature.split('/').pop() || scenario.feature });
  const byAction = new Map<string, { produced: Map<string, { effect: SilentEffect | ObservedEffect; example: HoleProducer; producers: Map<string, HoleProducer> }>; asserted: Set<string>; unplayedChecks: string[] }>();
  for (const scenario of scenarios) {
    const observed: readonly ObservedEffect[] = runOf(scenario)?.observedEffects ?? [];
    const unverified = unverifiedEffectsOf(runOf(scenario));
    const moved = [...unverified, ...observed];
    const readInFull = keysReadInFull(observed, unverified);
    const unplayedChecks = checksItCouldNotPlay(scenario, runOf(scenario));
    for (const action of scenario.actions ?? []) {
      const entry = byAction.get(action) ?? { produced: new Map(), asserted: new Set<string>(), unplayedChecks: [] as string[] };
      for (const key of readInFull) entry.asserted.add(key);
      entry.unplayedChecks.push(...unplayedChecks);
      for (const effect of moved) {
        const key = holeEffectKeyOf(effect);
        const record = entry.produced.get(key) ?? { effect, example: producerOf(scenario), producers: new Map<string, HoleProducer>() };
        entry.produced.set(key, record);
        record.producers.set(runKeyOf(scenario), producerOf(scenario));
      }
      byAction.set(action, entry);
    }
  }
  return [...byAction]
    .map(([action, entry]) => ({
      action,
      gaps: [...entry.produced].filter(([key]) => !entry.asserted.has(key) && !entry.unplayedChecks.some((check) => checkCovers(check, key))).map(([, record]) => ({ ...record.effect, example: record.example, producers: [...record.producers.values()] })),
    }))
    .filter((holes) => holes.gaps.length > 0)
    .sort((more, fewer) => fewer.gaps.length - more.gaps.length);
}

// A scenario that checked some rows of a part and left others covers none of it: a phrase covers only the rows it read.
function keysReadInFull(observed: readonly ObservedEffect[], unverified: readonly MeasuredChange[]): Set<string> {
  const leftUnread = new Set(unverified.map(holeEffectKeyOf));
  return new Set(observed.map(holeEffectKeyOf).filter((key) => !leftUnread.has(key)));
}

/**
 * The changes a scenario checks by its phrases, as the analysis reads them, when this run could not check them: left
 * out, never started, or stopped before them. One a hook of the project skips checks nothing at any run, and a
 * refusal produces no change: on a system its checks only deny one.
 */
function checksItCouldNotPlay(scenario: HoleScenario, run: Pick<ScenarioRun, 'status' | 'notStarted'> | undefined): string[] {
  const skippedByTheProject = run?.status === 'skipped' && run.notStarted !== true;
  if (run?.status === 'passed' || skippedByTheProject || expectsARefusal(scenario)) return [];
  return (scenario.gherkin ?? [])
    .filter((step) => step.role === 'outcome')
    .flatMap((step) => (step.systems ?? []).filter((system) => system.reading === 'change' && system.absent !== true))
    .map((system) => withoutChangeSuffix(system.key));
}

function expectsARefusal(scenario: HoleScenario): boolean {
  const refusedStatus = (scenario.outcomes ?? []).some((outcome) => /^[45]\d\d$/.test(outcome));
  return refusedStatus || (scenario.gherkin ?? []).some((step) => step.expectsRefusal === true || step.businessRefusal === true);
}

/** A check of a table covers what is created in one of its facets, and a check of a facet the table it cuts. */
function checkCovers(check: string, effect: string): boolean {
  const within = (inner: string, outer: string): boolean => inner.startsWith(`${outer}:`) || inner.startsWith(`${outer}.`);
  return check === effect || within(check, effect) || within(effect, check);
}

/** By its real name: keyed by its API, one operation checked would hide another left unchecked. */
export function holeEffectKeyOf(effect: MeasuredChange): string {
  return withoutChangeSuffix(changedPartOf(effect));
}

function withoutChangeSuffix(name: string): string {
  return name.replace(/\.(created|updated|removed)$/, '');
}

export interface HoleRunReading {
  readonly status?: string;
  readonly silentEffects?: readonly MeasuredChange[];
  readonly observedEffects?: readonly MeasuredChange[];
}

/** All the scenarios of a use case, so the reader can confirm the hole is real; those that produce one of its gaps flagged. */
export function holeScenariosOf<Scenario extends { readonly actions?: readonly string[] }>(
  action: string,
  holes: readonly UseCaseHoles[],
  scenarios: readonly Scenario[],
  runOf: (scenario: Scenario) => HoleRunReading | undefined,
): { readonly scenario: Scenario; readonly produces: boolean }[] {
  const gapKeys = new Set((holes.find((hole) => hole.action === action)?.gaps ?? []).map(holeEffectKeyOf));
  return scenarios
    .filter((scenario) => (scenario.actions ?? []).includes(action))
    .map((scenario) => {
      const run = runOf(scenario);
      return { scenario, produces: [...unverifiedEffectsOf(run), ...(run?.observedEffects ?? [])].some((effect) => gapKeys.has(holeEffectKeyOf(effect))) };
    });
}
