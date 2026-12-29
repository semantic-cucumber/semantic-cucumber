import { Systems, immediately, storageKey } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers, forgetDrivers, useDrivers } from '@semantic-cucumber/system/internal';
import { describe, expect, it } from 'vitest';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';
import { noteCheckTarget, noteFacetTarget, notedTargets } from '../../../src/runtime/steps/noted-targets';
import { PhraseStep } from '../../../src/runtime/steps/phrase-step';
import { parsePhrase } from '../../../src/vocabulary/steps/phrase';

const stepOf = (phrase: string): PhraseStep => new PhraseStep(parsePhrase(phrase), 'Then.Fact');
const notedOf = (phrase: string) => notedTargets().filter((noted) => noted.phrase === phrase);

describe('the targets the loaded steps give', () => {
  it('keeps those of a phrase in the order written', () => {
    const step = stepOf('the parcel is booked');
    const first = {};
    const second = {};
    noteCheckTarget(step, 'requested', first);
    noteCheckTarget(step, 'notSent', second);

    expect(notedOf('the parcel is booked')).toEqual([
      { phrase: 'the parcel is booked', operation: 'Fact', facets: [], checks: [{ verb: 'requested', target: first }, { verb: 'notSent', target: second }] },
    ]);
  });

  it('notes a negated verb as the absence it checks', () => {
    useDrivers({ browser: Drivers.browser({ readLocalStorage: async () => ({}) } as unknown as Adapters.BrowserClient) });
    const storage = Systems.BrowserStorage.create({ name: 'storage:noted', area: 'localStorage', keys: { cart: storageKey<string[]>('cart') } });
    const harness = stepHarness();
    const effects = new EffectRegistry();
    const observation = new ScenarioObservation();
    const { Fact } = withOperations(harness.define, { phrases: harness.phrases, effects: { effects, observation: () => observation } }) as unknown as {
      Fact(phrase: string): { readonly not: { changedIn(target: unknown, ...rest: unknown[]): unknown } };
    };

    Fact('the cart is left alone').not.changedIn(storage.keys.cart, immediately());

    expect(notedOf('the cart is left alone').flatMap((noted) => noted.checks.map((check) => check.verb))).toEqual(['unchangedIn']);
    forgetDrivers();
  });

  it('keeps the callback of a check, which alone says what it asserts', () => {
    const callback = () => undefined;
    noteCheckTarget(stepOf('the parcel is kept'), 'holdsIn', {}, callback);

    expect(notedOf('the parcel is kept')[0]?.checks[0]?.callback).toBe(callback);
  });

  it('reads a phrase registered again from its last registration', () => {
    const system = {};
    noteFacetTarget(stepOf('no carrier answers'), 'State', system);
    noteFacetTarget(stepOf('no carrier answers'), 'State', system);

    expect(notedOf('no carrier answers').map((noted) => noted.facets)).toEqual([[system]]);
  });
});
