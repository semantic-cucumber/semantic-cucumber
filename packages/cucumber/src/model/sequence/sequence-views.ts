import { declaredEndpoints, type DeclaredApiSystem } from './declared-endpoints';
import { buildSequenceView } from './sequence-view';
import type { Execution } from '../facts/run/execution';
import { actsOf, type ActStep } from '../acts';
import { startingActorsOf, type StartedBy } from '../scenario-start';

interface ScenarioIdentity {
  readonly key: string;
  readonly feature: string;
  readonly scenario: string;
  readonly startedBy?: StartedBy;
  readonly actions: readonly string[];
  readonly gherkin?: readonly ActStep[];
}

/**
 * Adds each scenario's drawable sequence to the execution. Only fills what is missing, so a
 * model frozen before views existed gets them at render time, and a frozen view is kept as is.
 */
export function withSequenceViews(
  execution: Execution,
  scenarios: readonly ScenarioIdentity[],
  apis: readonly DeclaredApiSystem[],
  project: string | null,
): Execution {
  const endpoints = declaredEndpoints(apis);
  const scenarioByKey = new Map(scenarios.map((scenario) => [scenario.key, scenario]));
  const byScenario = Object.fromEntries(
    Object.entries(execution.byScenario).map(([key, run]) => {
      const scenario = scenarioByKey.get(key);
      // A run the model lists no scenario for is never shown: no view to draw.
      if (run.sequence === undefined || run.sequenceView !== undefined || scenario === undefined) return [key, run];
      const view = buildSequenceView({
        sequence: run.sequence,
        effects: {
          observed: run.observedEffects ?? [],
          consumed: run.consumedQueries ?? [],
          silent: run.silentEffects ?? [],
        },
        requests: run.requests ?? [],
        endpoints,
        project,
        ...actorOf(scenario),
        // Several acts would all take the first use case's name: each call keeps its own then.
        ...(scenario.actions[0] !== undefined && actsOf(scenario).length <= 1 ? { action: scenario.actions[0] } : {}),
      });
      return [key, view === undefined ? run : { ...run, sequenceView: view }];
    }),
  );
  return { ...execution, byScenario };
}

function actorOf(scenario: ScenarioIdentity): { readonly actor?: string } {
  const [actor] = startingActorsOf(scenario);
  return actor === undefined ? {} : { actor };
}
