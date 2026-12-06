import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { BrowserClient, SerializedLocator } from '@semantic-cucumber/system';
import { Actor, AnonymousActor } from '../../../src/runtime/actors/actor';
import type { Credentials } from '../../../src/runtime/actors/actor';
import { UI, locatorOf } from '../../../src/runtime/front/pages';
import { expectedRefusals, forgetRefusals, refusalKindOf, stoppingAtRefusal } from '../../../src/runtime/front/access-denied';
import { UseCases, type UseCase } from '../../../src/runtime/use-cases/use-case';

class Customer extends Actor {
  override credentials(): Credentials {
    return { headers: { authorization: 'Bearer customer' } };
  }
}

const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The cart',
  elements: { total: UI.components.element(UI.by.testId('cart-total')), checkOut: UI.components.button('Check out'), giftWrap: UI.by.label('Gift wrapping') },
});
const LoginPage = UI.page({ route: '/login', scope: UI.by.css('main'), access: 'public', description: 'Sign in', elements: { form: UI.components.element(UI.by.testId('login')) } });

type Shown = 'absent' | 'disabled' | 'enabled';

function plugBrowser(shown: (locator: SerializedLocator) => Shown, redirectTo?: string) {
  const clicked: SerializedLocator[] = [];
  let current = 'about:blank';
  const client: BrowserClient = {
    async open() {},
    async navigate(to) {
      current = redirectTo ?? to;
    },
    async currentUrl() {
      return current;
    },
    async readStorage() {
      return {};
    },
    async snapshot(projection) {
      const state = projection.locator === undefined ? 'enabled' : shown(projection.locator as SerializedLocator);
      return { subject: projection.subject, items: state === 'absent' ? [] : [{ disabled: state === 'disabled' }] };
    },
    async isVisible() {
      return true;
    },
    async click(locator) {
      if (shown(locator) === 'absent') throw new Error('locator.click: Timeout 30000ms exceeded.');
      clicked.push(locator);
    },
    async fill() {},
    async select() {},
    async close() {},
  };
  useDrivers({ browser: Drivers.browser(client) });
  return { clicked: () => clicked };
}

const sameTarget = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const checkOutShown = (state: Shown) => (locator: SerializedLocator) => (sameTarget(locator, locatorOf(CartPage.checkOut)) ? state : 'enabled');

const placeOrder = UseCases.create({
  description: 'Place an order',
  ui: {
    access: 'authenticated',
    exec: async (customer) => {
      await customer.open(CartPage);
      await customer.click(CartPage.checkOut);
      await customer.click(CartPage.giftWrap);
    },
  },
});

const playing = (text: string) => (stepText: string, pattern: string) => stepText === pattern && stepText === text;
const theWhen = (customer: Actor) => stoppingAtRefusal(() => customer.performs(placeOrder as unknown as UseCase<void>))();

beforeEach(() => forgetRefusals(50));
afterEach(() => forgetDrivers());

describe('a refusal by a hidden target', () => {
  beforeEach(() => {
    expectedRefusals.declare('the customer cannot place the order', { form: 'hides', target: CartPage.checkOut });
    expectedRefusals.enter(['the customer places the order', 'the customer cannot place the order'], playing('the customer cannot place the order'));
  });

  it('stops the When on the target it hides, without failing it', async () => {
    const browser = plugBrowser(checkOutShown('absent'));

    await theWhen(new Customer('customer', 'customer'));

    expect(browser.clicked()).toEqual([]);
    expect(() => expectedRefusals.confirm()).not.toThrow();
  });

  it('tells, once the Then confirmed it, the kind of refusal the actor met', async () => {
    plugBrowser(checkOutShown('absent'));

    await theWhen(new Customer('customer', 'customer'));
    expect(await expectedRefusals.confirmedRefusal()).toBeUndefined();
    expectedRefusals.confirm();

    expect(await expectedRefusals.confirmedRefusal()).toEqual({ kind: 'forbidden' });
  });

  it('fails the Then when the When went to its end', async () => {
    plugBrowser(checkOutShown('enabled'));

    await theWhen(new Customer('customer', 'customer'));

    expect(() => expectedRefusals.confirm()).toThrow(
      'The When went to its end: the refusal expected on the button "Check out", hidden, never came.',
    );
  });
});

describe('a refusal by a disabled target', () => {
  beforeEach(() => {
    expectedRefusals.declare('the customer cannot check out yet', { form: 'disables', target: CartPage.checkOut });
    expectedRefusals.enter(['the customer cannot check out yet'], playing('the customer cannot check out yet'));
  });

  it('reads the state before clicking and stops on a disabled target', async () => {
    const browser = plugBrowser(checkOutShown('disabled'));

    await theWhen(new Customer('customer', 'customer'));

    expect(browser.clicked()).toEqual([]);
    expect(() => expectedRefusals.confirm()).not.toThrow();
  });

  it('fails the When on another target that is missing, as without a refusal', async () => {
    plugBrowser((locator) => (sameTarget(locator, CartPage.giftWrap) ? 'absent' : 'enabled'));

    await expect(theWhen(new Customer('customer', 'customer'))).rejects.toThrow('Timeout 30000ms exceeded');
  });
});

describe('a refusal the page notifies', () => {
  beforeEach(() => {
    expectedRefusals.declare('the visitor is sent to sign in', { form: 'notifiedBy', notifier: LoginPage });
    expectedRefusals.enter(['the visitor is sent to sign in'], playing('the visitor is sent to sign in'));
  });

  it('stops the When when the page opened lands elsewhere', async () => {
    const browser = plugBrowser(checkOutShown('enabled'), '/login');

    await theWhen(new Customer('visitor', 'visitor'));

    expect(browser.clicked()).toEqual([]);
  });

  // The page asked for is the one refused only when nothing was tried on it: a gesture refused is no refusal of its page.
  it('tells the refusal met at the opening of a page apart from the one a gesture met after it', async () => {
    plugBrowser(checkOutShown('enabled'), '/login');
    await theWhen(new Customer('visitor', 'visitor'));
    expectedRefusals.markConfirmed();

    expect((await expectedRefusals.confirmedRefusal())?.atOpening).toBe(true);

    expectedRefusals.enter(['the visitor is sent to sign in'], playing('the visitor is sent to sign in'));
    plugBrowser(checkOutShown('absent'));
    await theWhen(new Customer('visitor', 'visitor'));
    expectedRefusals.markConfirmed();

    expect(await expectedRefusals.confirmedRefusal()).not.toHaveProperty('atOpening');
  });

  // A scenario goes on after its Then: what was refused is told by the gesture before it, not by those that follow.
  it('keeps the navigation that met the refusal, whatever the actors do once the Then confirmed it', async () => {
    plugBrowser(checkOutShown('enabled'), '/login');
    const visitor = new Customer('visitor', 'visitor');
    await visitor.navigate('/cart');
    expectedRefusals.markConfirmed();
    await visitor.click(CartPage.giftWrap);
    await new Customer('customer', 'customer').click(CartPage.giftWrap);

    expect((await expectedRefusals.confirmedRefusal())?.atOpening).toBe(true);
  });

  it('stops the When on a gesture that fails, the notification judging', async () => {
    plugBrowser(checkOutShown('absent'));

    await expect(theWhen(new Customer('visitor', 'visitor'))).resolves.toBeUndefined();
  });
});

describe('a scenario that expects no refusal', () => {
  it('fails on a missing target, as before', async () => {
    plugBrowser(checkOutShown('absent'));
    expectedRefusals.enter(['the customer places the order'], () => false);

    await expect(theWhen(new Customer('customer', 'customer'))).rejects.toThrow('Timeout 30000ms exceeded');
  });
});

describe('the kind of a refusal', () => {
  it('is unauthenticated for an actor that presents nothing, forbidden for one signed in', async () => {
    expect(await refusalKindOf(new AnonymousActor('visitor', 'visitor'))).toBe('unauthenticated');
    expect(await refusalKindOf(new Customer('customer', 'customer'))).toBe('forbidden');
  });
});

describe('declaring a refusal', () => {
  it('refuses hides on an element that is only read, pointing to Then.Fact', () => {
    expect(() =>
      expectedRefusals.declare('the price is not shown', { form: 'hides', target: UI.components.element(UI.by.testId('price')) as never }),
    ).toThrow('"the price is not shown": hides takes a target of a gesture (a UI.components.button, a UI.components.link, a locator of the page). What a page only shows is checked by Then.Fact(…).not.shown(element).');
  });
});
