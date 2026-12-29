import { describe, expect, it } from 'vitest';
import { Systems, immediately, storageKey, throughout } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers } from '@semantic-cucumber/system/internal';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';

type Check = (...args: unknown[]) => Chain;
interface Chain {
  readonly appears: Check;
  readonly disappears: Check;
  readonly shown: Check;
  readonly holdsIn: Check;
  readonly changedIn: Check;
  readonly not: { readonly appears: Check; readonly disappears: Check; readonly shown: Check };
}

function Fact(phrase: string): Chain {
  const harness = stepHarness();
  const ops = withOperations(harness.define, {
    phrases: harness.phrases,
    effects: { effects: new EffectRegistry(), observation: () => new ScenarioObservation() },
  }) as unknown as { Fact: (phrase: string) => Chain };
  return ops.Fact(phrase);
}

const browser = Drivers.browser({} as Adapters.BrowserClient);
const readings = {
  route: browser.route(),
  localStorage: browser.localStorage(),
  sessionStorage: browser.sessionStorage(),
  cookies: browser.cookies(),
  'a key of a declared storage': Systems.BrowserStorage.create({ name: 'storage:shop', area: 'localStorage', keys: { cart: storageKey('cart') } }).keys.cart,
};

describe('the verbs of the screen on what the browser holds', () => {
  for (const [what, reading] of Object.entries(readings)) {
    it(`refuses them on ${what}, naming .holdsIn`, () => {
      expect(() => Fact('it appears').appears(reading)).toThrow(/is not an element of a page.*\.holdsIn\(/);
      expect(() => Fact('it disappears').disappears(reading)).toThrow(/is not an element of a page.*\.holdsIn\(/);
      expect(() => Fact('it is shown').shown(reading)).toThrow(/is not an element of a page.*\.holdsIn\(/);
      expect(() => Fact('nothing appears').not.appears(reading, throughout('3s'))).toThrow(/is not an element of a page.*\.holdsIn\(/);
      expect(() => Fact('nothing disappears').not.disappears(reading, immediately())).toThrow(/is not an element of a page.*\.holdsIn\(/);
      expect(() => Fact('it is not shown').not.shown(reading)).toThrow(/is not an element of a page.*\.holdsIn\(/);
    });

  }

  // A key of a declared storage is compared with its mark: these read what is there now, their mark freezing nothing.
  for (const what of ['route', 'localStorage', 'sessionStorage', 'cookies'] as const) {
    it(`names .holdsIn, not a verb of the screen, when ${what} is read as a change`, () => {
      expect(() => Fact('it changed').changedIn(readings[what])).toThrow(/Write \.holdsIn\(/);
    });
  }

  it('keeps them on an element of a page', () => {
    const element = browser.state({ subject: 'cart', mode: 'state', locator: { css: '.cart' } } as never);
    expect(() => Fact('a line appears').appears(element)).not.toThrow();
    expect(() => Fact('a line disappears').disappears(element)).not.toThrow();
    expect(() => Fact('the cart is shown').shown(element)).not.toThrow();
  });
});
