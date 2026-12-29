import { describe, expect, it } from 'vitest';
import { Actor } from '../../../src/runtime/actors/actor';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { legacyDependencies, ScenarioWorld } from '../../../src/runtime/steps/legacy';
import { wayDependencies } from '../../../src/runtime/steps/ways';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { dataTable, stepHarness } from './play-step';
import { builtByLibrary } from '../../built-by-library';

class Customer extends Actor {}

type Handler = (parameter: { pickle?: { name?: string; steps?: { text: string }[] } }) => void;

/** Semantic steps registered as the library does, and scenarios entered as Cucumber's Before hook does. */
function suite() {
  const harness = stepHarness({ actors: { customer: Customer } });
  const before: Handler[] = [];
  const legacy = legacyDependencies((handler) => before.push(handler), (text) => harness.compilation.recognizes(text));
  const ways = wayDependencies((handler) => before.push(handler), () => undefined);
  const ops = withOperations(harness.define, { phrases: harness.phrases, legacy, ways });
  const enter = (...steps: string[]): void => {
    harness.compile();
    for (const handler of before) handler({ pickle: { name: 'a scenario', steps: steps.map((text) => ({ text })) } });
  };
  return { ...harness, ops, before, enter };
}

describe('.forLegacyScenarios(): the former body of a shared phrase', () => {
  it('stays unplayed in a scenario whose every step is semantic', async () => {
    const { ops, enter, play } = suite();
    const played: string[] = [];
    ops.ActorProperty('the {customer} email is unconfirmed', { name: 'restricted', establish: () => played.push('semantic') })
      .forLegacyScenarios(() => played.push('legacy'));

    enter('the customer email is unconfirmed');
    await play('the customer email is unconfirmed');

    expect(played).toEqual(['semantic']);
  });

  it('is played in a scenario that still has a step the semantic phrases do not know', async () => {
    const { ops, enter, play } = suite();
    const played: string[] = [];
    ops.ActorProperty('the {customer} email is unconfirmed', { name: 'restricted', establish: () => played.push('semantic') })
      .forLegacyScenarios(() => played.push('legacy'));

    enter('the customer email is unconfirmed', 'the customer is not enabled for the shop in the accounts back office');
    await play('the customer email is unconfirmed');

    expect(played).toEqual(['legacy']);
  });

  it('receives what the former regex captured: the values without the actors, then the attachment, the World as this', async () => {
    const { ops, enter, play } = suite();
    const seen: unknown[] = [];
    const table = dataTable([{ warehouseId: 'W-0001' }]);
    ops.ActorPerforms('the {customer} adds the warehouse {warehouseId:string} with {count:int} parcel(s):', () => undefined)
      .forLegacyScenarios(function (this: { name: string }, warehouseId: string, count: number, attached: unknown) {
        seen.push(this.name, warehouseId, count, attached);
      });

    enter('a step only the legacy suite knows');
    await play('the customer adds the warehouse "W-0001" with 2 parcels:', table, { name: 'world' });

    expect(seen).toEqual(['world', 'W-0001', 2, table]);
  });

  it('passes a DataTable to the former body of a fact without refusing it, though no check reads it', async () => {
    const { ops, enter, play } = suite();
    const seen: unknown[] = [];
    const events = builtByLibrary({ name: 'bus:orders', semanticFamily: 'message' as const, mark: () => 0, since: () => [] });
    const table = dataTable([{ id: 'o-1' }]);
    ops.Fact('the following order is recorded:')
      .sent(events)
      .forLegacyScenarios((attached: unknown) => seen.push(attached));

    enter('the following order is recorded:', 'the customer is not enabled for the shop in the accounts back office');
    await play('the following order is recorded:', table);

    expect(seen).toEqual([table]);
  });

  it('resolves no actor, so an undeclared one cannot fail before the former body', async () => {
    const { ops, enter, play } = suite();
    const world: Record<string, unknown> = {};
    ops.ActorProperty('the {customer} email is unconfirmed', { name: 'restricted', establish: () => undefined }).forLegacyScenarios(() => undefined);

    enter('a legacy step');
    await play('the customer email is unconfirmed', undefined, world);

    expect(Object.getOwnPropertySymbols(world)).toEqual([]);
    expect(Object.keys(world)).toEqual([]);
  });

  it('chains after the ways of an action', async () => {
    const { ops, enter, play } = suite();
    const played: string[] = [];
    ops.ActorPerforms('the {customer} opens the board', 'the URL', () => played.push('url'))
      .via('the tab', () => played.push('tab'))
      .forLegacyScenarios(() => played.push('legacy'));

    enter('a legacy step');
    await play('the customer opens the board');

    expect(played).toEqual(['legacy']);
  });

  it('leaves the semantic body to every step outside a scenario Cucumber entered', async () => {
    const { ops, play } = suite();
    const played: string[] = [];
    ops.ActorPerforms('the {customer} is told {outcome:string}', () => played.push('semantic')).forLegacyScenarios(() => played.push('legacy'));

    await play('the customer is told "done"');

    expect(played).toEqual(['semantic']);
  });

  it('installs its hook once, and only when a step declares a former body', () => {
    const { ops, before } = suite();

    ops.ActorPerforms('the {customer} is told', () => undefined);
    expect(before).toHaveLength(0);

    ops.ActorPerforms('the {customer} is told twice', () => undefined).forLegacyScenarios(() => undefined);
    ops.ActorPerforms('the {customer} is told thrice', () => undefined).forLegacyScenarios(() => undefined);
    expect(before).toHaveLength(1);
  });

  it('refuses two former bodies for one phrase', () => {
    const { ops } = suite();
    const chain = ops.ActorPerforms('the {customer} is told', () => undefined);
    chain.forLegacyScenarios(() => undefined);

    expect(() => chain.forLegacyScenarios(() => undefined)).toThrow(/two legacy bodies/);
  });

  it('refuses a former body that is not a function', () => {
    const { ops } = suite();

    expect(() => ops.ActorPerforms('the {customer} is told', () => undefined).forLegacyScenarios('stub' as never)).toThrow(/a function/);
  });
});

// In an inherited scenario the former body checks the system, the observation must not accuse it.
describe('a former body, for the observation', () => {
  const journal = builtByLibrary({ name: 'socket', form: 'journal' as const, mark: () => 0, since: () => [] as unknown[] });
  const PHRASE = 'a live notification is delivered';
  const sameText = (text: string, pattern: unknown): boolean => text === pattern;

  function registered(withFormerBody: boolean): EffectRegistry {
    const harness = stepHarness({ actors: { customer: Customer } });
    const effects = new EffectRegistry();
    const legacy = legacyDependencies(() => undefined, (text) => harness.compilation.recognizes(text));
    const ops = withOperations(harness.define, { phrases: harness.phrases, legacy, effects: { effects, observation: () => new ScenarioObservation() } });
    const chain = ops.Fact(PHRASE).changedIn(journal, () => undefined);
    if (withFormerBody) chain.forLegacyScenarios(() => undefined);
    return effects;
  }

  it('leaves its system out of what an inherited scenario watches', () => {
    expect(registered(true).systemsFor([PHRASE], sameText, true)).toEqual([]);
  });

  it('keeps its system in what an entirely semantic scenario watches', () => {
    expect(registered(true).systemsFor([PHRASE], sameText, false)).toEqual([journal]);
  });

  it('changes nothing for a phrase without one, even in an inherited scenario', () => {
    expect(registered(false).systemsFor([PHRASE], sameText, true)).toEqual([journal]);
  });
});

describe('ScenarioWorld', () => {
  const known = new Set(['semantic a', 'semantic b']);

  it('plays the semantic bodies when every step is semantic, Background included', () => {
    const world = new ScenarioWorld((text) => known.has(text));
    world.enter(['semantic a', 'semantic b']);

    expect(world.playsLegacy()).toBe(false);
  });

  it('plays the former bodies as soon as one step is not', () => {
    const world = new ScenarioWorld((text) => known.has(text));
    world.enter(['semantic a', 'legacy c']);

    expect(world.playsLegacy()).toBe(true);
  });

  it('judges each scenario anew', () => {
    const world = new ScenarioWorld((text) => known.has(text));
    world.enter(['legacy c']);
    world.enter(['semantic a']);

    expect(world.playsLegacy()).toBe(false);
  });
});
