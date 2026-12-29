import { describe, expect, it } from 'vitest';
import { FrontActs } from '../../../src/runtime/front/front-acts';
import type { AnyObservable, Movement } from '../../../src/runtime/observation/observation';
import type { UseCasePlay } from '../../../src/runtime/use-cases/ui-openings';
import { builtByLibrary } from '../../built-by-library';

function journal(name: string) {
  const entries: string[] = [];
  const system = builtByLibrary({ name, form: 'journal', mark: async () => entries.length, since: async (mark: number) => entries.slice(mark) }) as AnyObservable;
  return { system, add: (entry: string) => void entries.push(entry) };
}

function storageKey(name: string) {
  let kept = 'absent';
  const system = builtByLibrary({ name, form: 'state', readsPresent: true, mark: async () => kept, since: async () => kept, fingerprint: async () => kept }) as AnyObservable;
  return { system, write: (value: string) => void (kept = value) };
}

// MongoDB and SQLite give no fingerprint of their own: the library reads their documents or their rows whole.
function storedCollection(name: string) {
  const documents: string[] = [];
  const system = builtByLibrary({ name, form: 'state', storedTable: { database: name, instance: 'default', table: 'reviews', sliced: false }, mark: async () => [...documents], since: async () => documents }) as unknown as AnyObservable;
  return { system, add: (document: string) => void documents.push(document) };
}

const movementOf = (system: AnyObservable): Movement => ({ system, delta: ['moved'] });

// One play of a use case's exec: the same use case played twice is two plays.
const playOf = (description: string): UseCasePlay => ({ description });

async function actOf(acts: FrontActs, gestures: readonly { readonly play?: UseCasePlay; readonly opens: boolean }[]): Promise<void> {
  acts.enterStep(true);
  for (const gesture of gestures) {
    await acts.gesture(gesture.play, gesture.opens);
    if (gesture.opens && gesture.play !== undefined) await acts.arrived();
  }
  acts.enterStep(false);
}

describe('the acts of a front scenario, read for the effects nobody checked', () => {
  it('leaves an act without gesture to the back rule: every effect nobody checked is a hole', async () => {
    const mail = journal('mail:outbox');
    const acts = new FrontActs();
    acts.watch([mail.system], []);

    await actOf(acts, []);

    expect(await acts.sort([movementOf(mail.system)])).toEqual({ holes: [movementOf(mail.system)], others: [] });
  });

  it('holds what the opening of a page wrote in a collection without a fingerprint to that opening, not to the gesture', async () => {
    const cart = storageKey('storage:shop.cart');
    const views = storedCollection('mongo:catalog.views');
    const acts = new FrontActs();
    acts.watch([], [cart.system, views.system]);

    const addToCart = playOf('Add to cart');
    acts.enterStep(true);
    await acts.gesture(addToCart, true);
    await acts.arrived();
    views.add('desk-lamp');
    await acts.pageSettled();
    await acts.gesture(addToCart, false);
    cart.write('desk-lamp');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(cart.system), movementOf(views.system)])).toEqual({
      holes: [movementOf(cart.system)],
      others: [movementOf(views.system)],
    });
  });

  it('holds a page that wrote after the browser said it was there to its opening, once marked again at its first gesture', async () => {
    const cart = storageKey('storage:shop.cart');
    const viewed = storageKey('storage:tab.recentlyViewed');
    const acts = new FrontActs();
    acts.watch([], [cart.system, viewed.system]);

    const addToCart = playOf('Add to cart');
    acts.enterStep(true);
    await acts.gesture(addToCart, true);
    await acts.arrived();
    const awaitedBeforeTheGesture = acts.awaitsTheSettledPage();
    viewed.write('desk-lamp');
    await acts.pageSettled();
    await acts.gesture(addToCart, false);
    cart.write('desk-lamp');
    acts.enterStep(false);

    expect([awaitedBeforeTheGesture, acts.awaitsTheSettledPage()]).toEqual([true, false]);
    expect(await acts.sort([movementOf(cart.system), movementOf(viewed.system)])).toEqual({
      holes: [movementOf(cart.system)],
      others: [movementOf(viewed.system)],
    });
  });

  it('awaits no page for a gesture of a Given, which opens no page of the act', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    await acts.gesture(playOf('Add to cart'), true);
    await acts.arrived();

    expect(acts.awaitsTheSettledPage()).toBe(false);
  });

  it('holds a use case of one gesture to what that gesture did after its page opened', async () => {
    const cart = storageKey('storage:shop.cart');
    const viewed = storageKey('storage:tab.recentlyViewed');
    const acts = new FrontActs();
    acts.watch([], [cart.system, viewed.system]);

    const addToCart = playOf('Add to cart');
    acts.enterStep(true);
    await acts.gesture(addToCart, true);
    viewed.write('desk-lamp');
    await acts.arrived();
    await acts.gesture(addToCart, false);
    cart.write('desk-lamp');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(cart.system), movementOf(viewed.system)])).toEqual({
      holes: [movementOf(cart.system)],
      others: [movementOf(viewed.system)],
    });
  });

  it('holds a use case played by its opening alone to everything its arrival did', async () => {
    const commands = journal('orders:cancelOrder');
    const acts = new FrontActs();
    acts.watch([commands.system], []);

    acts.enterStep(true);
    await acts.gesture(playOf('Cancel an order'), true);
    commands.add('POST /orders/o-1/cancel');
    await acts.arrived();
    acts.enterStep(false);

    expect(await acts.sort([movementOf(commands.system)])).toEqual({ holes: [movementOf(commands.system)], others: [] });
  });

  it('leaves among the other effects what a page wrote by itself before the use case left it without a gesture', async () => {
    const viewed = storageKey('storage:tab.recentlyViewed');
    const orders = journal('orders:placeOrder');
    const buyAgain = playOf('Buy a product again');
    const acts = new FrontActs();
    acts.watch([orders.system], [viewed.system]);

    acts.enterStep(true);
    await acts.gesture(buyAgain, true);
    await acts.arrived();
    viewed.write('desk-lamp');
    await acts.gesture(buyAgain, true);
    await acts.arrived();
    await acts.gesture(buyAgain, false);
    orders.add('POST /orders desk-lamp');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(viewed.system), movementOf(orders.system)])).toEqual({
      holes: [movementOf(orders.system)],
      others: [movementOf(viewed.system)],
    });
  });

  it('can tell whose the effects are when the act made no gesture or one play of one use case, and cannot otherwise', async () => {
    const withoutGesture = new FrontActs();
    await actOf(withoutGesture, []);
    const oneUseCase = new FrontActs();
    await actOf(oneUseCase, [{ play: playOf('Cancel an order'), opens: true }]);
    const outsideAUseCase = new FrontActs();
    await actOf(outsideAUseCase, [{ opens: true }]);
    const twoPlays = new FrontActs();
    await actOf(twoPlays, [{ play: playOf('Cancel an order'), opens: true }, { play: playOf('Cancel an order'), opens: true }]);

    expect([withoutGesture, oneUseCase, outsideAUseCase, twoPlays].map((acts) => acts.attributesEffects())).toEqual([true, true, false, false]);
  });

  it('claims nothing of an opening alone played outside a use case', async () => {
    const commands = journal('orders:cancelOrder');
    const acts = new FrontActs();
    acts.watch([commands.system], []);

    await actOf(acts, [{ opens: true }, { opens: true }]);

    expect(await acts.sort([movementOf(commands.system)])).toEqual({ holes: [], others: [movementOf(commands.system)] });
  });

  it('claims nothing of a use case whose openings alone played twice', async () => {
    const commands = journal('orders:cancelOrder');
    const acts = new FrontActs();
    acts.watch([commands.system], []);

    await actOf(acts, [
      { play: playOf('Cancel an order'), opens: true },
      { play: playOf('Cancel an order'), opens: true },
    ]);

    expect(await acts.sort([movementOf(commands.system)])).toEqual({ holes: [], others: [movementOf(commands.system)] });
  });

  it('holds a use case of several gestures to what its gestures did after its page opened', async () => {
    const toasts = journal('dom:layout::toasts');
    const wishlist = journal('wishlist:addItem');
    const addToWishlist = playOf('Add a product to the wishlist');
    const acts = new FrontActs();
    acts.watch([toasts.system, wishlist.system], []);

    acts.enterStep(true);
    await acts.gesture(addToWishlist, true);
    toasts.add('Welcome back');
    await acts.arrived();
    await acts.gesture(addToWishlist, false);
    await acts.gesture(addToWishlist, false);
    wishlist.add('POST /wishlist desk-lamp');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(toasts.system), movementOf(wishlist.system)])).toEqual({
      holes: [movementOf(wishlist.system)],
      others: [movementOf(toasts.system)],
    });
  });

  it('holds a use case that opens a second page to what its gestures did on each, never to what each arrival wrote', async () => {
    const cart = storageKey('storage:shop.cart');
    const viewed = storageKey('storage:tab.recentlyViewed');
    const orders = journal('orders:placeOrder');
    const buyAgain = playOf('Buy a product again');
    const acts = new FrontActs();
    acts.watch([orders.system], [cart.system, viewed.system]);

    acts.enterStep(true);
    await acts.gesture(buyAgain, true);
    await acts.arrived();
    await acts.gesture(buyAgain, false);
    cart.write('desk-lamp');
    await acts.gesture(buyAgain, true);
    viewed.write('desk-lamp');
    await acts.arrived();
    await acts.gesture(buyAgain, false);
    orders.add('POST /orders desk-lamp');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(cart.system), movementOf(viewed.system), movementOf(orders.system)])).toEqual({
      holes: [movementOf(cart.system), movementOf(orders.system)],
      others: [movementOf(viewed.system)],
    });
  });

  it('claims nothing of gestures played outside a use case, a page opened by its address included', async () => {
    const viewed = storageKey('storage:tab.recentlyViewed');
    const acts = new FrontActs();
    acts.watch([], [viewed.system]);

    await actOf(acts, [{ opens: true }]);

    expect(await acts.sort([movementOf(viewed.system)])).toEqual({ holes: [], others: [movementOf(viewed.system)] });
  });

  it('claims nothing when the act plays the same use case twice', async () => {
    const cart = storageKey('storage:shop.cart');
    const acts = new FrontActs();
    acts.watch([], [cart.system]);

    const firstPlay = playOf('Set aside for later');
    const secondPlay = playOf('Set aside for later');
    await actOf(acts, [
      { play: firstPlay, opens: true },
      { play: firstPlay, opens: false },
      { play: secondPlay, opens: true },
      { play: secondPlay, opens: false },
    ]);

    expect(await acts.sort([movementOf(cart.system)])).toEqual({ holes: [], others: [movementOf(cart.system)] });
  });

  it('counts only the gestures of the When, not those of a Given or a Then', async () => {
    const cart = storageKey('storage:shop.cart');
    const acts = new FrontActs();
    acts.watch([], [cart.system]);

    await acts.gesture(undefined, true);
    const setAside = playOf('Set aside for later');
    await actOf(acts, [
      { play: setAside, opens: true },
      { play: setAside, opens: false },
    ]);
    cart.write('oak-chair');
    await acts.gesture(undefined, false);

    expect(await acts.sort([movementOf(cart.system)])).toEqual({ holes: [movementOf(cart.system)], others: [] });
  });

  it('tells a journal the gesture wrote from one only the arrival wrote', async () => {
    const toasts = journal('dom:layout::toasts');
    const commands = journal('catalog:withdrawProduct');
    const acts = new FrontActs();
    acts.watch([toasts.system, commands.system], []);

    const takeOffSale = playOf('Take a product off sale');
    acts.enterStep(true);
    await acts.gesture(takeOffSale, true);
    toasts.add('Welcome back');
    await acts.arrived();
    await acts.gesture(takeOffSale, false);
    commands.add('POST /products/desk-lamp/withdraw');
    acts.enterStep(false);

    expect(await acts.sort([movementOf(toasts.system), movementOf(commands.system)])).toEqual({
      holes: [movementOf(commands.system)],
      others: [movementOf(toasts.system)],
    });
  });

  it('keeps a hole a table without fingerprint wrote, its arrival being unknown', async () => {
    const table = builtByLibrary({ name: 'db:shop.orders', form: 'state', mark: async () => [], since: async () => [] }) as AnyObservable;
    const acts = new FrontActs();
    acts.watch([], [table]);

    const placeOrder = playOf('Place the order');
    await actOf(acts, [
      { play: placeOrder, opens: true },
      { play: placeOrder, opens: false },
    ]);

    expect(await acts.sort([movementOf(table)])).toEqual({ holes: [movementOf(table)], others: [] });
  });

  it('says a scenario played in the browser from its first gesture, one of a Given included', async () => {
    const acts = new FrontActs();
    acts.watch([], []);
    const beforeAnyGesture = acts.playedInBrowser();

    await acts.gesture(undefined, true);

    expect([beforeAnyGesture, acts.playedInBrowser()]).toEqual([false, true]);
  });

  it('forgets the browser of the previous scenario', async () => {
    const acts = new FrontActs();
    await acts.gesture(undefined, true);

    acts.watch([], []);

    expect(acts.playedInBrowser()).toBe(false);
  });

  it('forgets the previous scenario when it watches the next one', async () => {
    const cart = storageKey('storage:shop.cart');
    const acts = new FrontActs();
    acts.watch([], [cart.system]);
    await actOf(acts, [{ opens: true }]);

    acts.watch([], [cart.system]);

    expect(await acts.sort([movementOf(cart.system)])).toEqual({ holes: [movementOf(cart.system)], others: [] });
  });
});

describe('the opening of the page of a use case', () => {
  it('is the act\'s only while a When plays: a Given that opens a page starts no gesture of the act', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(false);
    const inAGiven = await acts.arrived();
    acts.enterStep(true);
    const inAWhen = await acts.arrived();

    expect([inAGiven, inAWhen]).toEqual([false, true]);
  });
});

describe('a gesture of a front scenario', () => {
  it('is the act\'s only while a When plays', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(false);
    const save = playOf('Save');
    const inAGiven = await acts.gesture(save, false);
    acts.enterStep(true);
    const inAWhen = await acts.gesture(save, false);

    expect([inAGiven, inAWhen]).toEqual([false, true]);
  });
});

describe('a page the act left loading', () => {
  it('is the page a When opened by a plain navigation, no use case playing', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(true);
    await acts.gesture(undefined, true);

    expect(acts.leavesAnOpenedPageLoading()).toBe(true);
  });

  it('is still the page a When opened when the gesture made on it did not wait for it', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(true);
    await acts.gesture(undefined, true);
    await acts.gesture(undefined, false);

    expect(acts.leavesAnOpenedPageLoading()).toBe(true);
  });

  it('is none once a gesture waited for the opened page at rest', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(true);
    await acts.gesture(undefined, true);
    acts.noteThePageAtRest();
    await acts.gesture(undefined, false);

    expect(acts.leavesAnOpenedPageLoading()).toBe(false);
  });

  it('is none for an act that opened no page, after an earlier act that did', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    acts.enterStep(true);
    await acts.gesture(undefined, true);
    acts.enterStep(false);
    acts.enterStep(true);
    await acts.gesture(undefined, false);

    expect(acts.leavesAnOpenedPageLoading()).toBe(false);
  });

  it('is none when only a Given opened a page', async () => {
    const acts = new FrontActs();
    acts.watch([], []);

    await acts.gesture(undefined, true);

    expect(acts.leavesAnOpenedPageLoading()).toBe(false);
  });
});
