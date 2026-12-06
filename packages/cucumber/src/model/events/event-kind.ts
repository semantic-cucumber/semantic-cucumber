import type { GherkinSystem, ScenarioModel } from '../scenario-model';
import { thenStepsAfterTheEvent } from './after-the-event';

/** An event has no HTTP code. `ignored` also says an event rejected: no Then tells one from the other surely. */
export type EventCaseKind = 'nominal' | 'inputDown' | 'ignored';

/** An event ignored or rejected is a legitimate behavior, not a box to tick: shown only when a scenario covers it. */
export const EXPECTED_EVENT_CASES: readonly EventCaseKind[] = ['nominal', 'inputDown'];

/** In display order: expected, then observed. */
export const EVENT_CASE_KINDS: readonly EventCaseKind[] = [...EXPECTED_EVENT_CASES, 'ignored'];

type ThenReading = 'change' | 'state' | 'absence';

/**
 * Read on what the Thens after the event verify, never on what the run observed: several handlers may hear the event,
 * and an effect seen proves nothing of the scenario's use case. A state read proves neither a change nor
 * its absence, so it classes nothing.
 */
export function classifyEventScenario(model: ScenarioModel): EventCaseKind | undefined {
  const outages = model.dependencies.filter((dependency) => dependency.failing);
  if (outages.length > 0) return outages.every((dependency) => dependency.outage === 'missed') ? undefined : 'inputDown';

  const readings = thenStepsAfterTheEvent(model).flatMap((step) => (step.systems ?? []).map((system) => thenReadingOf(system, model)));
  if (readings.includes('change')) return 'nominal';
  return readings.includes('absence') && !readings.includes('state') ? 'ignored' : undefined;
}

/** A model frozen before the reading was kept is read on what its scenario writes or changes. */
function thenReadingOf(system: GherkinSystem, model: ScenarioModel): ThenReading | undefined {
  if (system.absent === true) return 'absence';
  if (system.reading !== undefined) return system.reading;
  if (system.mentioned === true) return 'state';
  return writtenByTheScenario(system.key, model) ? 'change' : undefined;
}

function writtenByTheScenario(key: string, model: ScenarioModel): boolean {
  return (
    (model.stateChanges ?? []).some((change) => change.key === key) ||
    model.writes.some((write) => key === write.system || key === `${write.system}:${write.operation}`)
  );
}
