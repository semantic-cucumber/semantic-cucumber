import { afterEach, describe, expect, it } from 'vitest';
import { Systems, immediately, storageKey, within } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { KeptNow, forgetDrivers } from '@semantic-cucumber/system/internal';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { stepHarness } from './play-step';

interface CartLine {
  readonly sku: string;
  readonly quantity: number;
}

interface KeptLines {
  readonly should: {
    beAbsent(): void;
    contain(expected: unknown): void;
    containExactly(expected: readonly unknown[]): void;
  };
  where(expected: unknown): KeptLines;
}

type Check = (...args: any[]) => Chain; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Chain {
  readonly changedIn: Check;
  readonly createdIn: Check;
  readonly holdsIn: Check;
  readonly not: { readonly changedIn: Check };
}

const LAMP: CartLine = { sku: 'desk-lamp', quantity: 1 };

/** A browser keeping what the test says under the keys of the shop, and the storage a project declares over it. */
function shop(initial: Record<string, unknown> = {}) {
  const local: Record<string, string> = Object.fromEntries(Object.entries(initial).map(([name, value]) => [name, JSON.stringify(value)]));
  useDrivers({ browser: Drivers.browser({ readLocalStorage: async () => ({ ...local }) } as unknown as Adapters.BrowserClient) });
  const storage = Systems.BrowserStorage.create({
    name: 'storage:shop',
    area: 'localStorage',
    keys: { cart: storageKey<CartLine[]>('cart'), recentlyViewed: storageKey<string[]>('recentlyViewed') },
  });
  return {
    ...storage.keys,
    appWrites: (name: string, value: unknown) => (local[name] = JSON.stringify(value)),
    appRemoves: (name: string) => delete local[name],
  };
}

/** The phrase registered, the When of the scenario begun as the run begins it, the phrase played. */
function scenario() {
  const harness = stepHarness();
  const effects = new EffectRegistry();
  const observation = new ScenarioObservation();
  const ops = withOperations(harness.define, { phrases: harness.phrases, effects: { effects, observation: () => observation } }) as unknown as {
    Fact: (phrase: string) => Chain;
  };
  return {
    Fact: ops.Fact,
    observation,
    async beginWhen(...phrases: string[]): Promise<void> {
      observation.watch(effects.systemsFor(phrases, (text, pattern) => text === pattern));
      await observation.baselineSentinels();
      await observation.enterActionGroup();
    },
    play: (phrase: string) => harness.play(phrase),
    async uncheckedWrites() {
      await observation.snapshotSentinels();
      return observation.holes();
    },
  };
}

afterEach(() => forgetDrivers());

describe('a key the browser keeps, checked as a change of the When', () => {
  it('passes for a cart the When wrote, its callback verifying what the browser keeps now', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.containExactly([LAMP]));
    await run.beginWhen('the browser keeps the lamp in the cart');
    kept.appWrites('cart', [LAMP]);

    await expect(run.play('the browser keeps the lamp in the cart')).resolves.toBeUndefined();
  });

  it('fails for a cart the When wrote otherwise, naming the check and the key', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the chair in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain({ sku: 'oak-chair' }));
    await run.beginWhen('the browser keeps the chair in the cart');
    kept.appWrites('cart', [LAMP]);

    await expect(run.play('the browser keeps the chair in the cart')).rejects.toThrow('should.contain failed on storage:shop.cart.');
  });

  it('fails for a cart a Given posed and the When left as it was, its callback never called', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    const handed: unknown[] = [];
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: unknown) => handed.push(lines));
    await run.beginWhen('the browser keeps the lamp in the cart');

    await expect(run.play('the browser keeps the lamp in the cart')).rejects.toThrow('"storage:shop.cart" did not change during this When');
    expect(handed).toEqual([]);
  });

  it('passes for a key the When removed, verified absent', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    run.Fact('the cart is forgotten').changedIn(kept.cart, (lines: KeptLines) => lines.should.beAbsent());
    await run.beginWhen('the cart is forgotten');
    kept.appRemoves('cart');

    await expect(run.play('the cart is forgotten')).resolves.toBeUndefined();
  });

  it('fails for a key the When removed where its content was expected, saying nothing is kept', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    kept.appRemoves('cart');

    await expect(run.play('the browser keeps the lamp in the cart')).rejects.toThrow(
      'should.contain failed on storage:shop.cart. The browser keeps nothing under it. To verify that it keeps nothing, use beAbsent.',
    );
  });

  it('fails for a cart emptied where it was expected absent: an empty list is kept', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    run.Fact('the cart is forgotten').changedIn(kept.cart, (lines: KeptLines) => lines.should.beAbsent());
    await run.beginWhen('the cart is forgotten');
    kept.appWrites('cart', []);

    await expect(run.play('the cart is forgotten')).rejects.toThrow('should.beAbsent failed on storage:shop.cart. The browser keeps [] under it.');
  });

  it('passes once the key changed, its removal verified as an absence', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    run.Fact('the cart is forgotten').changedIn(kept.cart, (lines: KeptLines) => lines.should.beAbsent());
    await run.beginWhen('the cart is forgotten');
    kept.appRemoves('cart');

    await expect(run.play('the cart is forgotten')).resolves.toBeUndefined();
  });

  it('counts the key among what the scenario verified', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    kept.appWrites('cart', [LAMP]);

    await run.play('the browser keeps the lamp in the cart');

    expect(run.observation.observed()).toEqual([{ system: kept.cart, delta: new KeptNow([LAMP]) }]);
  });
});

// Opening a page writes already: the products seen, a session. Only what the gesture writes is the use case's.
describe('a key the page writes as it opens', () => {
  it('is no change of a use case that then makes its gesture', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the lamp is remembered as seen').changedIn(kept.recentlyViewed, (seen: KeptLines) => seen.should.contain('desk-lamp'));
    await run.beginWhen('the lamp is remembered as seen');
    kept.appWrites('recentlyViewed', ['desk-lamp']);
    await run.observation.openedPage.pageOpenedByTheAct();
    await run.observation.openedPage.gestureOnTheOpenedPage();

    await expect(run.play('the lamp is remembered as seen')).rejects.toThrow('did not change during this When');
  });

  it('leaves what the gesture writes after the opening a change', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    await run.observation.openedPage.pageOpenedByTheAct();
    await run.observation.openedPage.gestureOnTheOpenedPage();
    kept.appWrites('cart', [LAMP]);

    await expect(run.play('the browser keeps the lamp in the cart')).resolves.toBeUndefined();
  });

  it('is the change of a use case played by its opening alone', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the lamp is remembered as seen').changedIn(kept.recentlyViewed, (seen: KeptLines) => seen.should.contain('desk-lamp'));
    await run.beginWhen('the lamp is remembered as seen');
    kept.appWrites('recentlyViewed', ['desk-lamp']);
    await run.observation.openedPage.pageOpenedByTheAct();

    await expect(run.play('the lamp is remembered as seen')).resolves.toBeUndefined();
  });

  it('keeps the mark of the first page opened when the use case opens another', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    await run.observation.openedPage.pageOpenedByTheAct();
    await run.observation.openedPage.gestureOnTheOpenedPage();
    kept.appWrites('cart', [LAMP]);
    await run.observation.openedPage.pageOpenedByTheAct();
    await run.observation.openedPage.gestureOnTheOpenedPage();

    await expect(run.play('the browser keeps the lamp in the cart')).resolves.toBeUndefined();
  });
});

describe('what else writes during the When', () => {
  // The library puts the session of the actor in the browser at its first gesture, inside the When: setup, late.
  it('takes for no change what the library itself wrote under the key', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the cart is left as it was').not.changedIn(kept.cart, immediately());
    await run.beginWhen('the cart is left as it was');
    await run.observation.excludeLibraryWrite(async () => {
      kept.appWrites('cart', [LAMP]);
    });

    await expect(run.play('the cart is left as it was')).resolves.toBeUndefined();
  });

  it('still counts what the application wrote before the library did', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    kept.appWrites('cart', [LAMP]);
    await run.observation.excludeLibraryWrite(async () => {
      kept.appWrites('recentlyViewed', ['desk-lamp']);
    });

    await expect(run.play('the browser keeps the lamp in the cart')).resolves.toBeUndefined();
  });

  // Gestures before a use case opens its page say nothing of who wrote what: the whole When is measured.
  it('keeps as a change what a gesture wrote before the use case opened its page', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp in the cart');
    await run.observation.openedPage.gestureOnTheOpenedPage();
    kept.appWrites('cart', [LAMP]);
    await run.observation.openedPage.pageOpenedByTheAct();
    await run.observation.openedPage.gestureOnTheOpenedPage();

    await expect(run.play('the browser keeps the lamp in the cart')).resolves.toBeUndefined();
  });
});

describe('a key the browser keeps, checked as left alone by the When', () => {
  it('passes while the browser keeps what it kept', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    run.Fact('the cart is left as it was').not.changedIn(kept.cart, immediately());
    await run.beginWhen('the cart is left as it was');

    await expect(run.play('the cart is left as it was')).resolves.toBeUndefined();
  });

  it('fails once the When wrote it, saying what the browser keeps now', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the cart is left as it was').not.changedIn(kept.cart, immediately());
    await run.beginWhen('the cart is left as it was');
    kept.appWrites('cart', [LAMP]);

    await expect(run.play('the cart is left as it was')).rejects.toThrow('"storage:shop.cart" changed during this When: the browser now keeps [{"sku":"desk-lamp","quantity":1}]');
  });

  it('refuses immediately() for a change, which is given time by within', () => {
    const kept = shop();

    expect(() => scenario().Fact('the cart is written').changedIn(kept.cart, immediately())).toThrow(/\.changedIn\(…\) received arguments it does not read/);
  });

  it('refuses a filter: a key keeps one value, with no part of a change to set aside', () => {
    const kept = shop();

    expect(() => scenario().Fact('the cart is left as it was').not.changedIn(kept.cart, immediately(), (lines: unknown) => lines)).toThrow(
      /\.not\.changedIn\(storage:shop\.cart, …\): "storage:shop\.cart" keeps one value, so nothing of its change can be set aside\. Write \.not\.changedIn\(storage:shop\.cart, immediately\(\)\)/,
    );
  });
});

describe('the kinds of change of a table, asked of a key the browser keeps', () => {
  it('are refused, naming .changedIn', () => {
    const kept = shop();

    expect(() => scenario().Fact('a line is added to the cart').createdIn(kept.cart)).toThrow(
      /\.createdIn\(storage:shop\.cart, …\): "storage:shop\.cart" keeps one value, which changes as a whole\. Write \.changedIn\(storage:shop\.cart, …\)/,
    );
  });
});

describe('a key the browser keeps, read as it stands', () => {
  it('verifies by a .holdsIn what the browser keeps now, whether a Given posed it or the When wrote it', async () => {
    const kept = shop({ cart: [LAMP] });
    const run = scenario();
    const chair = { sku: 'oak-chair', quantity: 2 };
    run.Fact('the browser keeps the chair').holdsIn(kept.cart, (lines: KeptLines) => lines.where({ sku: 'oak-chair' }).should.containExactly([chair]));
    await run.beginWhen('the browser keeps the chair');

    await expect(run.play('the browser keeps the chair')).rejects.toThrow("should.containExactly failed on storage:shop.cart, .where({ sku: 'oak-chair' }).");
    kept.appWrites('cart', [LAMP, chair]);
    await expect(run.play('the browser keeps the chair')).resolves.toBeUndefined();
  });

  it('verifies absent a key that keeps nothing, and fails once something is kept under it', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps no cart').holdsIn(kept.cart, (lines: KeptLines) => lines.should.beAbsent());
    await run.beginWhen('the browser keeps no cart');

    await expect(run.play('the browser keeps no cart')).resolves.toBeUndefined();
    kept.appWrites('cart', [LAMP]);
    await expect(run.play('the browser keeps no cart')).rejects.toThrow('The browser keeps [{"sku":"desk-lamp","quantity":1}] under it.');
  });

  it('reads the key again under within until what is expected is kept', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp').holdsIn(kept.cart, within('2s'), (lines: KeptLines) => lines.should.contain(LAMP));
    await run.beginWhen('the browser keeps the lamp');
    setTimeout(() => kept.appWrites('cart', [LAMP]), 150);

    await expect(run.play('the browser keeps the lamp')).resolves.toBeUndefined();
  });
});

describe('a key the When wrote, for the findings of the scenario', () => {
  function watching(run: ReturnType<typeof scenario>, ...keys: unknown[]): void {
    run.observation.watchForHoles([], keys as never);
  }

  it('is checked by a .changedIn: no effect left unchecked', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the lamp in the cart').changedIn(kept.cart, (lines: KeptLines) => lines.should.contain(LAMP));
    watching(run, kept.cart);
    await run.beginWhen('the browser keeps the lamp in the cart');
    kept.appWrites('cart', [LAMP]);
    await run.play('the browser keeps the lamp in the cart');

    expect(await run.uncheckedWrites()).toEqual([]);
  });

  // A .holdsIn says what the key keeps, never that the When wrote it: a Given could have.
  it('stays unchecked when only a .holdsIn reads it, as a table a .holdsIn reads does', async () => {
    const kept = shop();
    const run = scenario();
    run.Fact('the browser keeps the cart').holdsIn(kept.cart, (lines: KeptLines) => lines.should.containExactly([LAMP]));
    watching(run, kept.cart);
    await run.beginWhen('the browser keeps the cart');
    kept.appWrites('cart', [LAMP]);
    await run.play('the browser keeps the cart');

    expect(await run.uncheckedWrites()).toEqual([{ system: kept.cart, delta: new KeptNow([LAMP]) }]);
  });
});
