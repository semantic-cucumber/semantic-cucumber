import type { MessageKey } from '../../i18n/catalogs';
import type { Translate } from '../../i18n/translate';
import { withWays } from '../../configuration/project/variant-names';
import { effectsScopeOf, type EffectsScope, type ScopedRun } from '../../model/judgements/project/run/effects-scope';
import { effectsScopeLines } from './effects-scope-lines';
import { runGapsOf, type GapRun, type ScenarioGap } from '../../model/judgements/project/run/gaps-by-scenario';

const NAMED_EXAMPLES = 3;

/** How many, and where — the names of the first ones only, so that it never buries Cucumber's output. */
export interface Gap {
  readonly count: number;
  readonly places: readonly string[];
}

/** A scenario's run as far as its observation is judged: its status, what it left unchecked, mocked and put down. */
export type ObservedRun = GapRun;

/** What the observation of a run found, scenario by scenario: said by the run's summary, and by the console without it. */
export interface ObservationGaps {
  readonly unverifiedEffects: Gap;
  /** Of those, the scenarios whose write a Then reads as it stands: only a run with its analysis knows them. */
  readonly readAsState?: number;
  readonly uncalledStubs: Gap;
  readonly missedOutages: Gap;
  readonly unmockedQueries: Gap;
}

export function observationGapsOf(runs: readonly ObservedRun[], defaultWayOf: (scenarioKey: string) => string): ObservationGaps {
  const gaps = runGapsOf(runs, defaultWayOf);
  return {
    unverifiedEffects: gapOfScenarios(gaps.unverifiedEffects),
    uncalledStubs: gapOfScenarios(gaps.uncalledStubs),
    missedOutages: gapOfScenarios(gaps.missedOutages),
    unmockedQueries: gapOfScenarios(gaps.unmockedQueries),
  };
}

function gapOfScenarios(scenarios: readonly ScenarioGap[]): Gap {
  return gapOf(scenarios.map((found) => ({ action: withWays(found.scenario, found.ways), count: 1 })));
}

/** The lines that say them, unindented, in the order the summary gives them. */
export function observationGapLines(gaps: ObservationGaps, scope: EffectsScope, translate: Translate<MessageKey>): string[] {
  const unverified = gaps.unverifiedEffects.count;
  const scoped = effectsScopeLines(scope, unverified, translate);
  const readAsState = gaps.readAsState ?? 0;
  const advised = readAsState > 0 ? [translate('run.summary.unverifiedReadAsState', { count: readAsState })] : [];
  // Said even without an unverified effect: no line would otherwise tell that some effects could not be judged.
  const lines = unverified > 0 ? [translate('run.summary.unverifiedEffects', { count: unverified, places: placesOf(gaps.unverifiedEffects) }), ...[...scoped, ...advised].map((line) => `   ${line}`)] : scoped;
  const others: readonly (readonly [MessageKey, Gap])[] = [['run.summary.uncalledStubs', gaps.uncalledStubs], ['run.summary.missedOutages', gaps.missedOutages], ['run.summary.unmockedQueries', gaps.unmockedQueries]];
  return [...lines, ...gapLines(others, translate)];
}

export function hasObservationGaps(gaps: ObservationGaps): boolean {
  return gaps.unverifiedEffects.count + gaps.uncalledStubs.count + gaps.missedOutages.count + gaps.unmockedQueries.count > 0;
}

/** The same lines on their own, for the console of a run played without the report: empty when nothing was found. */
export function observedRunsNotice(
  runs: readonly (ObservedRun & ScopedRun)[],
  unmeasuredSystems: readonly string[],
  translate: Translate<MessageKey>,
): string {
  const lines = [
    // Only `run` plays the other ways of doing, and its summary says these lines in place of this notice.
    ...observationGapLines(observationGapsOf(runs, () => translate('ways.byDefault')), effectsScopeOf(runs), translate),
    ...gapLines([['run.summary.unmeasuredSystems', gapOf(unmeasuredSystems.map((system) => ({ action: system, count: 1 })))]], translate),
  ];
  return lines.length === 0 ? '' : ['', ...lines].join('\n');
}

export function gapLines(gaps: readonly (readonly [MessageKey, Gap])[], translate: Translate<MessageKey>): string[] {
  return gaps.flatMap(([key, gap]) => (gap.count > 0 ? [translate(key, { count: gap.count, places: placesOf(gap) })] : []));
}

export function gapOf(counts: readonly { readonly action: string; readonly count: number }[]): Gap {
  const concerned = counts.filter((entry) => entry.count > 0);
  return { count: concerned.reduce((total, entry) => total + entry.count, 0), places: concerned.map((entry) => entry.action) };
}

export function placesOf(gap: Gap): string {
  const named = gap.places.slice(0, NAMED_EXAMPLES).join(', ');
  return gap.places.length > NAMED_EXAMPLES ? `${named}, …` : named;
}
