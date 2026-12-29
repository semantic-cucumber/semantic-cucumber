import type { Unobserved } from '../../../../facts/run/observed-run';
import { runKey } from '../../../../facts/run/execution';
import { parseVariantName } from '../../../../../configuration/project/variant-names';
import type { ScenarioIdentity } from '../../../../../vocabulary/scenario-identity';
import { isOfAnotherStack, withoutStack } from '../stack-matrix';

/** What a scenario could not see of its systems, as the run kept it. */
export interface ScenarioUnobserved {
  readonly scenario: string;
  /** What tells it from a namesake. */
  readonly key: string;
  readonly unobserved: readonly Unobserved[];
}

export interface UnobservedNotice {
  readonly reason: Unobserved['reason'];
  readonly text: { readonly key: 'effects.busLate' | 'effects.busUnverified' | 'effects.channelUnobserved' | 'effects.viewsBuiltLate'; readonly params: Readonly<Record<string, string | number>> };
}

/** The scenarios a sentence names: the others are counted. */
const LISTED = 3;

interface ExecutionUnobserved {
  readonly byScenario?: Readonly<Record<string, { readonly unobserved?: readonly Unobserved[] }>>;
  readonly matrix?: { readonly stacks: readonly string[] };
}

/** The scenarios of a model's run that could not see one of their systems, by the names they ran under. */
export function unobservedIn(execution: ExecutionUnobserved | null | undefined): ScenarioUnobserved[] {
  const { byScenario = {}, matrix: { stacks } = { stacks: [] } } = execution ?? {};
  const reference = Object.entries(byScenario).filter(([key]) => !isOfAnotherStack(key, stacks));
  const elsewhere = Object.entries(byScenario).filter(([key]) => isOfAnotherStack(key, stacks));
  return [...reference, ...elsewhere].flatMap(([key, { unobserved }]) => (unobserved === undefined ? [] : [{ ...playedScenarioOf(withoutStack(key, stacks)), unobserved }]));
}

/** The scenario a run is of, whatever the stack and the way of doing it played: on two stacks, it is one scenario. */
function playedScenarioOf(key: string): Pick<ScenarioUnobserved, 'scenario' | 'key'> {
  const { scenario } = parseVariantName(key);
  return { key: scenario, scenario: scenario.slice(scenario.indexOf('|') + 1) };
}

/** The scenarios of the run that just ended, as its log kept them. */
export function unobservedOfRun(logged: readonly (ScenarioIdentity & Pick<ScenarioUnobserved, 'unobserved'>)[]): ScenarioUnobserved[] {
  return logged.map((run) => ({ ...playedScenarioOf(runKey(run)), unobserved: run.unobserved }));
}

/** What the end of a run and the top of its report say went unobserved, each cause once whatever the scenarios it touched. */
export function unobservedNoticesOf(scenarios: readonly ScenarioUnobserved[]): UnobservedNotice[] {
  return [lateBuses, unverifiedBuses, refusedChannels, viewsBuiltLate].flatMap((notice) => notice(scenarios) ?? []);
}

function lateBuses(scenarios: readonly ScenarioUnobserved[]): UnobservedNotice | undefined {
  const { names, facts } = touchedBy(scenarios, 'busLate');
  if (facts.length === 0) return undefined;
  return { reason: 'busLate', text: { key: 'effects.busLate', params: { count: names.length, boundMs: facts[0]!.waitedMs ?? 0, scenarios: listed(names) } } };
}

function unverifiedBuses(scenarios: readonly ScenarioUnobserved[]): UnobservedNotice | undefined {
  const buses = systemsOf(scenarios, 'busUnverified');
  return buses.length === 0 ? undefined : { reason: 'busUnverified', text: { key: 'effects.busUnverified', params: { count: buses.length, buses: buses.join(', ') } } };
}

function refusedChannels(scenarios: readonly ScenarioUnobserved[]): UnobservedNotice | undefined {
  const { names, facts } = touchedBy(scenarios, 'channelRefused');
  if (facts.length === 0) return undefined;
  return { reason: 'channelRefused', text: { key: 'effects.channelUnobserved', params: { count: names.length, scenarios: listed(names), reason: facts[0]!.cause ?? '' } } };
}

function viewsBuiltLate(scenarios: readonly ScenarioUnobserved[]): UnobservedNotice | undefined {
  const views = systemsOf(scenarios, 'viewBuiltLate');
  return views.length === 0 ? undefined : { reason: 'viewBuiltLate', text: { key: 'effects.viewsBuiltLate', params: { count: views.length, views: views.join(', ') } } };
}

function systemsOf(scenarios: readonly ScenarioUnobserved[], reason: Unobserved['reason']): readonly string[] {
  return [...new Set(touchedBy(scenarios, reason).facts.map((fact) => fact.system))];
}

function touchedBy(scenarios: readonly ScenarioUnobserved[], reason: Unobserved['reason']): { readonly names: readonly string[]; readonly facts: readonly Unobserved[] } {
  const touched = scenarios.map(({ scenario, key, unobserved }) => ({ scenario, key, facts: unobserved.filter((fact) => fact.reason === reason) })).filter(({ facts }) => facts.length > 0);
  const nameByKey = new Map(touched.map(({ key, scenario }) => [key, scenario]));
  return { names: [...nameByKey.values()], facts: touched.flatMap(({ facts }) => facts) };
}

function listed(names: readonly string[]): string {
  return `${names.slice(0, LISTED).join(', ')}${names.length > LISTED ? ', …' : ''}`;
}
