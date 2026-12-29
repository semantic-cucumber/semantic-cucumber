import type { ScenarioRun } from './execution';

/** An event the steps sent to the service on the run, and how many scenario runs sent it. */
export interface FedEvent {
  readonly id: string;
  readonly scenarios: number;
}

/**
 * What the service receives, measured as what it emits is: a message on its push channel always counts, a bus
 * message only as an event the service declares — a test may publish where the service does not listen.
 */
export function fedEventsOf(runs: readonly Pick<ScenarioRun, 'sentMessages'>[], declaredMessages: ReadonlySet<string>): FedEvent[] {
  const scenarios = new Map<string, number>();
  for (const run of runs) {
    const ids = new Set((run.sentMessages ?? []).filter((sent) => sent.kind === 'push' || declaredMessages.has(sent.id)).map((sent) => sent.id));
    for (const id of ids) scenarios.set(id, (scenarios.get(id) ?? 0) + 1);
  }
  return [...scenarios].map(([id, count]) => ({ id, scenarios: count }));
}
