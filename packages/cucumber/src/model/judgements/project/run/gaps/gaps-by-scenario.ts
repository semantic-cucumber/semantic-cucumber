import { referenceKeyOf, type ScenarioRun } from '../../../../facts/run/execution';
import { parseVariantName } from '../../../../../configuration/project/variant-names';
import { missedOutagesOf, type OutageReading } from '../../../../dependencies/dependency-outage';
import { reachedItsChecks, unverifiedEffectsOf } from '../../migration/unverified-effects';
import { waysOfAPartialGap } from '../../coverage/way-coverage';
import { referenceRuns } from '../stack-matrix';
import { unmockedQueriesOwedBy, type UnmockedGapReading } from './unmocked-gap';

/** A run as far as its gaps are judged: which scenario and way it played, what it left unchecked, mocked and put down. */
export type GapRun = OutageReading &
  UnmockedGapReading &
  Pick<ScenarioRun, 'feature' | 'line' | 'scenario' | 'stack' | 'earlyEmptiness'> & {
    readonly status?: string;
    readonly silentEffects?: readonly { readonly system: string }[];
  };

/** A scenario and what its runs are reproached with; `ways` only when the gap did not show in every way it played. */
export interface ScenarioGap {
  readonly scenario: string;
  readonly names: readonly string[];
  readonly ways?: readonly string[];
  /** The ways each name showed in, for the names another way of the scenario did not show. */
  readonly waysOfNames?: Readonly<Record<string, readonly string[]>>;
}

/** What the runs of the last run left, each scenario once whatever the ways of doing it played. */
export interface RunGaps {
  readonly unverifiedEffects: readonly ScenarioGap[];
  readonly uncalledStubs: readonly ScenarioGap[];
  readonly missedOutages: readonly ScenarioGap[];
  readonly unmockedQueries: readonly ScenarioGap[];
  readonly earlyEmptiness: readonly ScenarioGap[];
}

export function runGapsOf<Run extends GapRun>(runs: readonly Run[], defaultWayOf: (scenarioKey: string) => string, keepsEffect: (run: Run, effect: NonNullable<Run['silentEffects']>[number]) => boolean = () => true): RunGaps {
  // The report details the reference stack only: another stack's run is not another way of doing.
  const byScenario = runsByScenario(referenceRuns(runs));
  const gapsOf = (namesOf: (run: Run) => readonly string[]): ScenarioGap[] =>
    [...byScenario].flatMap(([key, played]) => scenarioGapOf(played, namesOf, defaultWayOf(key)));
  return {
    // A scenario that did not pass skipped the phrase that would have checked its effect: unreached, not unchecked.
    unverifiedEffects: gapsOf((run) => [...new Set(unverifiedEffectsOf(run).filter((effect) => keepsEffect(run, effect)).map((effect) => effect.system))]),
    // A stub is read uncalled only once the act ran: a scenario that failed after its When still did not call it.
    uncalledStubs: gapsOf((run) => run.uncalledStubs ?? []),
    missedOutages: gapsOf((run) => missedOutagesOf(run)),
    unmockedQueries: gapsOf((run) => unmockedQueriesOwedBy(run)),
    earlyEmptiness: gapsOf((run) => (run.earlyEmptiness ?? []).map((step) => step.text)),
  };
}

function runsByScenario<Run extends GapRun>(runs: readonly Run[]): Map<string, Run[]> {
  const byScenario = new Map<string, Run[]>();
  for (const run of runs) {
    const key = referenceKeyOf(run);
    byScenario.set(key, [...(byScenario.get(key) ?? []), run]);
  }
  return byScenario;
}

function scenarioGapOf<Run extends GapRun>(played: readonly Run[], namesOf: (run: Run) => readonly string[], defaultWay: string): ScenarioGap[] {
  const readings = played.map((run) => ({ way: parseVariantName(run.scenario).way ?? defaultWay, passed: reachedItsChecks(run), names: namesOf(run) }));
  const names = [...new Set(readings.flatMap((reading) => reading.names))];
  if (names.length === 0) return [];
  const waysShowing = (shows: (names: readonly string[]) => boolean): readonly string[] =>
    waysOfAPartialGap(readings.map((reading) => ({ way: reading.way, passed: reading.passed, shows: shows(reading.names) })));
  const ways = waysShowing((shown) => shown.length > 0);
  const waysOfNames = Object.fromEntries(
    names.flatMap((name) => {
      const showing = waysShowing((shown) => shown.includes(name));
      return showing.length === 0 ? [] : [[name, showing]];
    }),
  );
  const scenario = parseVariantName(played[0]!.scenario).scenario;
  return [{ scenario, names, ...(ways.length === 0 ? {} : { ways }), ...(Object.keys(waysOfNames).length === 0 ? {} : { waysOfNames }) }];
}
