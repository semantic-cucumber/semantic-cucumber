import { runKeyOf } from '../../../../../../vocabulary/scenario-identity';

type KeyedScenario = Parameters<typeof runKeyOf>[0];

/** A scenario's address is its file's folder, its file and its line, as its run key says them. */
export function scenarioAddressOf(scenario: KeyedScenario): string {
  return runKeyOf(scenario).split('|')[0] ?? '';
}

/** The scenario an address names, a longer path read from its end. */
export function scenarioAt<Scenario extends KeyedScenario>(scenarios: readonly Scenario[], address: string): Scenario | undefined {
  const parts = address.split('/');
  const exact = scenarios.find((scenario) => scenarioAddressOf(scenario) === parts.slice(-2).join('/'));
  if (exact) return exact;
  // An address written, or a model frozen, before the folder entered the key: its file alone, when one scenario has it.
  const named = scenarios.filter((scenario) => scenarioAddressOf(scenario).split('/').pop() === parts[parts.length - 1]);
  return named.length === 1 ? named[0] : undefined;
}
