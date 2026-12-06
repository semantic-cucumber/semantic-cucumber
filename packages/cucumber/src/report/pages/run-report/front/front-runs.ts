import { runKeyOf } from '../../../../vocabulary/scenario-identity';
import { capitalizeFirst } from '../../../../support/text/capitalize-first';
import { scenarioStatusOf } from '../../../../model/judgements/project/run/scenario-status';

/** A scenario as the front reads it: what joins it to its run, and the name the reader sees. */
export interface RunScenario {
  readonly key?: string;
  readonly feature: string;
  readonly scenario: string;
  readonly label?: string;
}

/** A run as the front reads it: the status of each scenario, the variants that replayed some with another way. */
export interface RunReading {
  readonly summary?: { readonly scenarios?: { readonly passed: number; readonly total: number } };
  readonly byScenario: Readonly<Record<string, { readonly status?: string; readonly replay?: unknown } | undefined>>;
  readonly variants?: Readonly<Record<string, readonly { readonly way: string; readonly key: string; readonly status: string }[] | undefined>>;
}

/** A scenario's name as the reader sees it: its label, without the feature's prefix, capitalized. */
export function displayNameOf(scenario: Pick<RunScenario, 'label'>): string {
  return capitalizeFirst((scenario.label || '').replace(/^\[[^\]]*\]:\s*/, ''));
}

/** A scenario's status over every way of doing it, as the lists of scenarios show it. */
export function runStatusOf(scenario: RunScenario, execution: RunReading | null | undefined): string | undefined {
  return scenarioStatusOf(runKeyOf(scenario), execution);
}

/** The status of the scenario's default way alone, its own execution: what the bar of its ways shows beside the others. */
export function defaultWayStatusOf(scenario: RunScenario, execution: RunReading | null | undefined): string | undefined {
  return execution ? execution.byScenario[runKeyOf(scenario)]?.status : undefined;
}

export function hasReplay(key: string, execution: RunReading | null | undefined): boolean {
  return execution?.byScenario[key]?.replay !== undefined;
}

/** The variants that replayed a scenario with another way of doing. */
export function variantsOf(scenario: RunScenario, execution: RunReading | null | undefined): readonly { readonly way: string; readonly status: string }[] {
  return execution && execution.variants ? (execution.variants[runKeyOf(scenario)] ?? []) : [];
}
