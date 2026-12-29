import { scenarioTally, type ScenarioRun } from '../../../../facts/run/execution';
import type { ScopeFinding } from '../../cases/scope-reading';
import { runGapsOf, type ScenarioGap } from './gaps-by-scenario';
import { unverifiedEffectsByUseCaseOf, type UnverifiedEffectsByUseCase, type UseCasesOfTheModel } from './unverified-effects-by-use-case';

/**
 * What only a run shows, as `check` repeats it: the analysis reads no execution, and the report was the only
 * place left to learn that a scenario changed something unchecked or stubbed a call that never came.
 */
export interface LastRunFindings {
  readonly scenarios: number;
  /** Their effects were not judged, whether they failed the run or were only skipped. */
  readonly notPassed: number;
  readonly leaks: readonly string[];
  readonly unjudgedSuccesses: readonly ScopeFinding[];
  readonly unverifiedEffects: readonly ScenarioGap[];
  readonly unverifiedByUseCase?: UnverifiedEffectsByUseCase;
  readonly uncalledStubs: readonly ScenarioGap[];
  readonly missedOutages: readonly ScenarioGap[];
  readonly unmockedQueries: readonly ScenarioGap[];
  readonly earlyEmptiness: readonly ScenarioGap[];
}

export function lastRunFindings(runs: readonly ScenarioRun[], scopeFindings: readonly ScopeFinding[], defaultWayOf: (scenarioKey: string) => string, useCases?: UseCasesOfTheModel): LastRunFindings {
  const scenariosOf = (reading: ScopeFinding['reading']): string[] => scopeFindings.filter((finding) => finding.reading === reading).map((finding) => finding.scenario);
  const tally = scenarioTally(runs);
  return {
    scenarios: tally.total,
    notPassed: tally.total - tally.passed,
    leaks: scenariosOf('possibleLeak'),
    unjudgedSuccesses: scopeFindings.filter((finding) => finding.reading === 'unjudgedSuccess'),
    ...runGapsOf(runs, defaultWayOf),
    ...(useCases === undefined ? {} : { unverifiedByUseCase: unverifiedEffectsByUseCaseOf(runs, useCases, defaultWayOf) }),
  };
}
