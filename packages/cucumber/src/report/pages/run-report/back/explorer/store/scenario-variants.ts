import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';

interface VariedScenario {
  readonly key?: string;
  readonly feature?: string;
  readonly scenario?: string;
  readonly journey?: readonly string[];
  readonly ways?: readonly { readonly way: string; readonly journey?: readonly string[] }[];
}

export type AsWay<Scenario> = Scenario & { readonly wayOf?: { readonly reference: Scenario; readonly way: string } };
export type OnStack<Scenario> = Scenario & { readonly stackOf?: { readonly reference: Scenario; readonly stack: string } };
export type ScenarioVariant<Scenario> = AsWay<Scenario> & OnStack<Scenario>;

/** The scenario as one of its ways of doing ran it: every run lookup then reads the way's own run. */
export function scenarioAsWay<Scenario extends VariedScenario>(scenario: Scenario, way: string): AsWay<Scenario> {
  if (!way) return scenario;
  return {
    ...scenario,
    scenario: `${scenario.scenario} · via ${way}`,
    key: `${runKeyOf(scenario)} · via ${way}`,
    journey: (scenario.ways ?? []).find((candidate) => candidate.way === way)?.journey ?? [],
    wayOf: { reference: scenario, way },
  };
}

/** The scenario as it went on one stack of a run on several stacks, the first being the reference. */
export function scenarioOnStack<Scenario extends VariedScenario>(scenario: Scenario, stack: string, stacks: readonly string[] | undefined): OnStack<Scenario> {
  if (!stacks || stack === stacks[0]) return scenario;
  return { ...scenario, scenario: `${scenario.scenario} · on ${stack}`, key: `${runKeyOf(scenario)} · on ${stack}`, stackOf: { reference: scenario, stack } };
}

/** The scenario a way or a stack varies, else the scenario itself. */
export function referenceOf<Scenario>(scenario: ScenarioVariant<Scenario>): Scenario {
  return scenario.stackOf?.reference ?? scenario.wayOf?.reference ?? scenario;
}
