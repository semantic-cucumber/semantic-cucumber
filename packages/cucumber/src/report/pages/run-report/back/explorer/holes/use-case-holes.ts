import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';
import type { Execution, ObservedEffect, ScenarioRun, SilentEffect } from '../../../../../../model/facts/run/execution';
import type { GherkinStep } from '../../../../../../model/scenario-model';
import { unverifiedEffectsOf } from '../../../../../../model/judgements/project/migration/unverified-effects';
import { listed, catalogText, type ViewText, type CatalogText } from '../../../../../../support/view-text';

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

/**
 * The holes of each use case: an effect its scenarios produce that none of them checks, the use cases with the most
 * first. The page runs its source, for the use case view and the overlay of the holes.
 */
export function useCaseHolesOf(scenarios: readonly HoleScenario[], execution: Pick<Execution, 'byScenario'> | null): UseCaseHoles[] {
  // A model frozen before the key existed filed its runs by file and name alone.
  const runOf = (scenario: HoleScenario) => execution?.byScenario[runKeyOf(scenario)];
  const producerOf = (scenario: HoleScenario): HoleProducer => ({ scenario: scenario.scenario, label: scenario.label, feature: scenario.feature.split('/').pop() || scenario.feature });
  const byAction = new Map<string, { produced: Map<string, { effect: SilentEffect | ObservedEffect; example: HoleProducer; producers: Map<string, HoleProducer> }>; asserted: Set<string>; unplayedChecks: string[] }>();
  for (const scenario of scenarios) {
    const observed: readonly ObservedEffect[] = runOf(scenario)?.observedEffects ?? [];
    const moved = [...unverifiedEffectsOf(runOf(scenario)), ...observed];
    const unplayedChecks = checksItCouldNotPlay(scenario, runOf(scenario));
    for (const action of scenario.actions ?? []) {
      const entry = byAction.get(action) ?? { produced: new Map(), asserted: new Set<string>(), unplayedChecks: [] as string[] };
      for (const effect of observed) entry.asserted.add(holeEffectKeyOf(effect));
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
    .map((system) => holeEffectKeyOf({ system: system.key }));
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

/** The key, not the shown name, which may join two names; checking a facet covers its table. */
export function holeEffectKeyOf(effect: { readonly system: string; readonly systemKey?: string }): string {
  return (effect.systemKey || effect.system.replace(' → ', ':')).replace(/\.(created|updated|removed)$/, '');
}

export interface AssertedFamily {
  readonly family: string;
  readonly count: number;
  readonly names: readonly string[];
}

/** No asserted effect is stated outright, an empty strip: that silence is the hole made visible. */
export function assertedStripOf(scenario: {
  readonly effects?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[];
  readonly stateChanges?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[];
}): AssertedFamily[] {
  const byFamily = new Map<string, string[]>();
  for (const effect of [...(scenario.effects ?? []), ...(scenario.stateChanges ?? [])])
    byFamily.set(effect.family, [...(byFamily.get(effect.family) ?? []), effect.system || effect.label || '']);
  return [...byFamily].map(([family, names]) => ({ family, count: names.length, names }));
}

export interface HoleRunReading {
  readonly status?: string;
  readonly silentEffects?: readonly { readonly system: string; readonly systemKey?: string }[];
  readonly observedEffects?: readonly { readonly system: string; readonly systemKey?: string }[];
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

/** A fingerprint (« N more entries ») knows a count, not the rows: nothing to open. */
export function openableGapOf(gap: { readonly samples?: readonly string[] }): boolean {
  return Boolean(gap.samples && gap.samples.length);
}

export interface HolesLabels {
  readonly changeSaid: (effect: HoleEffect) => ViewText;
  readonly familyOf: (system: string) => string;
}

export interface HoleGapShown {
  readonly system: string;
  readonly family: string;
  readonly change: ViewText;
  readonly payload: HoleEffect | null;
}

/** What the overlay of the holes shows: each use case with the effects none of its scenarios checks. */
export interface HolesScreen {
  readonly empty: CatalogText | null;
  readonly blocks: readonly {
    readonly action: string;
    readonly go: CatalogText;
    readonly count: number;
    readonly countLabel: CatalogText;
    readonly gaps: readonly HoleGapShown[];
  }[];
}

export interface HoleScenariosLabels<Scenario, Script> {
  readonly typeSaid: (family: string) => ViewText;
  readonly statusOf: (scenario: Scenario) => string | undefined;
  readonly statusSaid: (status: string) => ViewText;
  readonly scriptOf: (scenario: Scenario) => Script;
}

export interface HoleScenarioCard<Script> {
  readonly produces: { readonly label: CatalogText; readonly hint: CatalogText } | null;
  readonly strip: readonly { readonly family: string; readonly title: CatalogText; readonly count: number | null }[] | null;
  readonly stripEmpty: CatalogText | null;
  readonly status: { readonly status: string; readonly label: ViewText } | null;
  readonly script: Script;
}

/** What the dialog of the scenarios of a hole shows. */
export interface HoleScenariosScreen<Script> {
  readonly title: string;
  readonly cards: readonly HoleScenarioCard<Script>[];
  readonly empty: CatalogText | null;
}

// The labels are given, not imported: the page, which declares these functions too, knows no import.
export function holesScreenOf(holes: readonly UseCaseHoles[], labels: HolesLabels): HolesScreen {
  return {
    empty: holes.length === 0 ? { key: 'holes.none' } : null,
    blocks: holes.map((hole) => ({
      action: hole.action,
      go: { key: 'holes.seeScenarios' },
      count: hole.gaps.length,
      countLabel: { key: 'holes.count', params: { count: hole.gaps.length } },
      gaps: hole.gaps.map((gap) => ({ system: gap.system, family: labels.familyOf(gap.system), change: labels.changeSaid(gap), payload: openableGapOf(gap) ? gap : null })),
    })),
  };
}

export function holeScenariosScreenOf<Scenario extends { readonly actions?: readonly string[]; readonly effects?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[]; readonly stateChanges?: readonly { readonly family: string; readonly system?: string; readonly label?: string }[] }, Script>(
  action: string,
  holes: readonly UseCaseHoles[],
  scenarios: readonly Scenario[],
  runOf: (scenario: Scenario) => HoleRunReading | undefined,
  labels: HoleScenariosLabels<Scenario, Script>,
): HoleScenariosScreen<Script> {
  const cards = holeScenariosOf(action, holes, scenarios, runOf).map(({ scenario, produces }): HoleScenarioCard<Script> => {
    const strip = assertedStripOf(scenario);
    const status = labels.statusOf(scenario);
    return {
      produces: produces ? { label: { key: 'holes.produces' }, hint: { key: 'holes.producesHint' } } : null,
      strip: strip.length === 0 ? null : strip.map((entry) => ({ family: entry.family, title: catalogText('holes.strip.title', { type: labels.typeSaid(entry.family), names: listed(entry.names, 'comma') }), count: entry.count > 1 ? entry.count : null })),
      stripEmpty: strip.length === 0 ? { key: 'holes.noAssertedEffect' } : null,
      status: status ? { status, label: labels.statusSaid(status) } : null,
      script: labels.scriptOf(scenario),
    };
  });
  return { title: action, cards, empty: cards.length === 0 ? { key: 'explore.noScenario' } : null };
}
