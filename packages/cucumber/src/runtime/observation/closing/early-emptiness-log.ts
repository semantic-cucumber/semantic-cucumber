import type { EarlyEmptiness } from '../../../model/facts/run/observed-run';
import type { ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../attempts/forget-records';

export interface ScenarioEarlyEmptiness extends ScenarioIdentity {
  readonly steps: EarlyEmptiness[];
}

interface Store {
  readonly records: ScenarioEarlyEmptiness[];
  noticedInStep: boolean;
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/early-emptiness');

function store(): Store {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= { records: [], noticedInStep: false }) as Store;
}

export const earlyEmptinessLog = {
  notice(): void {
    store().noticedInStep = true;
  },
  noticedInStep(): boolean {
    return store().noticedInStep;
  },
  /** A step that failed says its own failure: only one that passed is left to be warned about. */
  endStep(scenario: ScenarioIdentity | undefined, step: EarlyEmptiness, passed: boolean): void {
    const state = store();
    const noticed = state.noticedInStep;
    state.noticedInStep = false;
    if (!noticed || !passed || scenario === undefined) return;
    const { feature, line, scenario: name } = scenario;
    const known = state.records.find((record) => record.feature === feature && record.line === line);
    if (known === undefined) state.records.push({ feature, line, scenario: name, steps: [step] });
    else known.steps.push(step);
  },
  snapshot(): readonly ScenarioEarlyEmptiness[] {
    return store().records;
  },
  forget(scenario: ScenarioIdentity): void {
    forgetRecordsOf(store().records, scenario);
  },
  reset(): void {
    store().records.length = 0;
    store().noticedInStep = false;
  },
};
