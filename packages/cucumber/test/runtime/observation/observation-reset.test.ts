import { describe, expect, it } from 'vitest';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';

const RUN_WIDE_FIELDS = ['readListeners', 'watchCost', 'unknownTypesOf'];

type Fields = Record<string, unknown>;

function fieldsOf(observation: ScenarioObservation): Fields {
  return observation as unknown as Fields;
}

function dirtied(value: unknown): unknown {
  if (value instanceof Map) return new Map([...value, [{}, 'left by the previous scenario']]);
  if (value instanceof Set) return new Set([...value, 'left by the previous scenario']);
  if (Array.isArray(value)) return [...value, 'left by the previous scenario'];
  if (typeof value === 'boolean') return !value;
  if (typeof value === 'number') return value + 1;
  return value;
}

function scenarioFields(observation: ScenarioObservation): Fields {
  return Object.fromEntries(Object.entries(fieldsOf(observation)).filter(([name]) => !RUN_WIDE_FIELDS.includes(name)));
}

describe('ScenarioObservation between two scenarios', () => {
  it('leaves nothing of the previous scenario once reset, whatever field it kept', () => {
    const observation = new ScenarioObservation();
    const fields = fieldsOf(observation);
    for (const name of Object.keys(scenarioFields(observation))) fields[name] = dirtied(fields[name]);

    observation.reset();

    expect(scenarioFields(observation)).toEqual(scenarioFields(new ScenarioObservation()));
  });

  it('keeps what the whole run set up', () => {
    const observation = new ScenarioObservation();
    const listener = (): void => undefined;
    observation.onRead(listener);

    observation.reset();

    expect(fieldsOf(observation).readListeners).toEqual([listener]);
  });

  it('checks every field the observation keeps', () => {
    expect(Object.keys(scenarioFields(new ScenarioObservation())).length).toBeGreaterThan(20);
  });
});
