import { describe, expect, it, vi } from 'vitest';
import { deliveringDelta, EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation, type AnyObservable } from '../../../src/runtime/observation/observation';
import { builtByLibrary } from '../../built-by-library';

const system = (name: string): AnyObservable => builtByLibrary({
  name,
  form: 'journal',
  mark: async () => 0,
  since: async () => [],
});

describe('EffectRegistry', () => {
  it('returns the system of an exact sentence', () => {
    const registry = new EffectRegistry();
    const mailbox = system('boîte');
    registry.record({ pattern: 'a mail is sent to {string}', system: mailbox });

    expect(registry.systemsOf('a mail is sent to {string}')).toEqual([mailbox]);
    expect(registry.systemsOf('une autre phrase')).toEqual([]);
  });

  // Two databases are two objects: a category could not tell which one.
  it('tells two systems of the same kind apart', () => {
    const registry = new EffectRegistry();
    const mongo = system('mongo:notifications');
    const mysql = system('mysql:shipping');
    registry.record({ pattern: 'a notification was stored', system: mongo });
    registry.record({ pattern: 'a shipment was created', system: mysql });

    const found = registry.systemsFor(
      ['a notification was stored'],
      (text, pattern) => text === pattern,
    );

    expect(found).toEqual([mongo]);
  });

  it('gathers the systems of several sentences, without duplicates', () => {
    const registry = new EffectRegistry();
    const mailbox = system('boîte');
    const base = system('base');
    registry.record({ pattern: 'a mail is sent', system: mailbox });
    registry.record({ pattern: 'a mail is sent to Marie', system: mailbox });
    registry.record({ pattern: 'a record is written', system: base });

    const found = registry.systemsFor(
      ['a mail is sent', 'a mail is sent to Marie', 'a record is written'],
      (text, pattern) => text === pattern,
    );

    expect(found).toEqual([mailbox, base]);
  });

  it('returns nothing when no sentence of the scenario observes', () => {
    const registry = new EffectRegistry();
    registry.record({ pattern: 'a mail is sent', system: system('boîte') });

    expect(registry.systemsFor(['la réponse contient 200'], (text, pattern) => text === pattern)).toEqual([]);
  });
});

describe('the corpus journals', () => {
  // Always watched: the only way to see an effect nobody observes.
  it('are all returned, whatever the scenario', () => {
    const registry = new EffectRegistry();
    const mailbox = system('boîte');
    registry.record({ pattern: 'a mail is sent', system: mailbox });
    registry.record({ pattern: 'a mail is sent to Marie', system: mailbox });

    expect(registry.journals()).toEqual([mailbox]);
  });

  it('exclude state systems, which cost a query', () => {
    const registry = new EffectRegistry();
    registry.record({
      pattern: 'a shipment was created',
      system: { ...system('base'), form: 'state' },
    });

    expect(registry.journals()).toEqual([]);
  });
});

describe('deliveringDelta', () => {
  // The callback gets what the When group produced, not the system state: "a mail went out" versus "what the
  // scenario just did sent a mail".
  it('delivers the delta as the first argument', async () => {
    const mailbox: AnyObservable = builtByLibrary({
      name: 'boîte',
      form: 'journal',
      mark: async () => 0,
      since: async () => ['courriel du groupe'],
    });
    const observation = new ScenarioObservation();
    observation.watch([mailbox]);
    await observation.enterActionGroup();

    const code = vi.fn();
    await deliveringDelta(code, mailbox, () => observation)('marie@exemple.fr');

    expect(code).toHaveBeenCalledWith(['courriel du groupe'], 'marie@exemple.fr');
  });

  // Cucumber reads fn.length to decide how to call the step; the delta parameter does not come from the sentence.
  it('announces only the sentence parameters to Cucumber', () => {
    const wrapper = deliveringDelta(
      ((_delta: unknown, _address: unknown) => undefined) as (...args: unknown[]) => unknown,
      system('boîte'),
      () => new ScenarioObservation(),
    );

    expect(wrapper.length).toBe(1);
  });

  it('notes that this system was consulted', async () => {
    const mailbox = system('boîte');
    const observation = new ScenarioObservation();
    observation.watch([mailbox]);
    await observation.enterActionGroup();

    await deliveringDelta(() => undefined, mailbox, () => observation)();
    await observation.closeGroup();

    expect(observation.unconsulted()).toEqual([]);
  });

  // An effect sentence in a scenario without a When is a writing mistake.
  it('throws when no When group came before', async () => {

    const observation = new ScenarioObservation();
    const mailbox = system('boîte');
    observation.watch([mailbox]);

    await expect(deliveringDelta(() => undefined, mailbox, () => observation)()).rejects.toThrow(
      /has no mark in this scenario/,
    );
  });
});
