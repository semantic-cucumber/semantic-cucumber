import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { within } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { attachAccessDenied, attachBusinessRefusal, type ThenAccessDenied, type ThenBusinessRefusal } from '../../../src/runtime/front/access-denied-step';
import { expectedRefusals, forgetRefusals } from '../../../src/runtime/front/access-denied';
import { UI } from '../../../src/runtime/front/pages';
import { forgetRefusalRecords, snapshotCutSteps } from '../../../src/runtime/front/refusal-log';

const CartPage = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: { checkOut: UI.components.button('Check out') } });
const LoginPage = UI.page({ route: '/login', scope: UI.by.css('main'), access: 'public', description: 'Sign in', elements: {} });
const AccountPage = UI.page({
  route: '/account',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'My account',
  elements: { denied: UI.components.element(UI.by.testId('denied')), tooLate: UI.components.element(UI.by.testId('too-late')) },
});

function captor(after: (hook: (parameter: never) => Promise<void>) => void = () => undefined) {
  const results: { pattern: string; check: () => void }[] = [];
  const facts: unknown[][] = [];
  const hooks: ((parameter: { pickle?: { steps?: { text?: string }[] } }) => void)[] = [];
  const Then = {
    UI: {},
    Result: (pattern: string, check: () => void) => {
      results.push({ pattern, check });
      return { forLegacyScenarios: () => undefined };
    },
    Fact: (pattern: string) => ({
      holdsIn: (...args: unknown[]) => {
        facts.push([pattern, ...args]);
        return { forLegacyScenarios: () => undefined };
      },
      shown: (...args: unknown[]) => {
        facts.push([pattern, ...args]);
        return { forLegacyScenarios: () => undefined };
      },
    }),
  };
  attachAccessDenied(Then, (hook) => hooks.push(hook), (text, pattern) => text === pattern, after as never);
  attachBusinessRefusal(Then);
  const attached = Then.UI as { AccessDenied: ThenAccessDenied; BusinessRefusal: ThenBusinessRefusal };
  return { AccessDenied: attached.AccessDenied, BusinessRefusal: attached.BusinessRefusal, results, facts, hooks };
}

const client = {
  async open() {},
  async navigate() {},
  async currentUrl() {
    return 'about:blank';
  },
  async readLocalStorage() {
    return {};
  },
  async snapshot(projection: { subject: string }) {
    return { subject: projection.subject, items: [] };
  },
  async isVisible() {
    return false;
  },
  async click() {},
  async fill() {},
  async select() {},
  async close() {},
} as unknown as Adapters.BrowserClient;

beforeEach(() => {
  forgetRefusals(10);
  forgetRefusalRecords();
  useDrivers({ browser: Drivers.browser(client) });
});
afterEach(() => forgetDrivers());

describe('Then.UI.AccessDenied', () => {
  it('stands a hidden target on a Then.Result that confirms the When stopped on it', () => {
    const { AccessDenied, results } = captor();

    AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);

    expect(results.map((result) => result.pattern)).toEqual(['the visitor cannot check out']);
  });

  it('reads, before each scenario, the refusal its steps expect', () => {
    const { AccessDenied, results, hooks } = captor();
    AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);
    AccessDenied('the customer cannot check out yet').disables(CartPage.checkOut);

    expect(hooks).toHaveLength(1);
    hooks[0]!({ pickle: { steps: [{ text: 'the visitor tries' }, { text: 'the visitor cannot check out' }] } });

    expect(() => results[0]!.check()).toThrow('the refusal expected on the button "Check out", hidden, never came');
    expect(expectedRefusals.isReached()).toBe(false);
  });

  it('checks a refusal told by a page on the route the browser reaches', () => {
    const { AccessDenied, facts } = captor();

    AccessDenied('the visitor is sent to sign in').notifiedBy(LoginPage);

    expect(facts[0]?.[0]).toBe('the visitor is sent to sign in');
    expect(facts[0]).toHaveLength(4);
  });

  it('checks a refusal told by an element on the element shown', async () => {
    const { AccessDenied, facts } = captor();
    const denied = AccountPage.denied;

    AccessDenied('the customer is told it is not allowed').notifiedBy(denied);

    expect(facts[0]?.[1]).toBe(denied);
    await expect((facts[0]?.[3] as (rows: unknown) => Promise<void>)([])).rejects.toThrow();
    await (facts[0]?.[3] as (rows: unknown) => Promise<void>)([{ text: 'Not allowed' }]);
    expect(await expectedRefusals.confirmedRefusal()).toBeUndefined();
  });
});

describe('Then.UI.AccessDenied with a callback reading the notification', () => {
  const declared = async (read: () => void) => {
    const { AccessDenied, facts, hooks } = captor();
    AccessDenied('the customer is told why').notifiedBy(AccountPage.denied, read);
    hooks[0]!({ pickle: { steps: [{ text: 'the customer is told why' }] } });
    return async () => (facts[0]?.[3] as (rows: unknown) => unknown)([{ text: 'Order confirmed' }]);
  };

  it('does not confirm the refusal while the callback fails', async () => {
    const check = await declared(() => {
      throw new Error('another message is shown');
    });

    const confirmed = vi.spyOn(expectedRefusals, 'markConfirmed');

    await expect(check()).rejects.toThrow('another message is shown');

    expect(confirmed).not.toHaveBeenCalled();
    confirmed.mockRestore();
  });

  it('does not confirm the refusal of a callback that returns its check without calling it', async () => {
    const check = await declared((() => () => undefined) as never);
    const confirmed = vi.spyOn(expectedRefusals, 'markConfirmed');

    await check();

    expect(confirmed).not.toHaveBeenCalled();
    confirmed.mockRestore();
  });

  it('confirms the refusal once the callback passes', async () => {
    const check = await declared(() => undefined);
    const confirmed = vi.spyOn(expectedRefusals, 'markConfirmed');

    await check();

    expect(confirmed).toHaveBeenCalledTimes(1);
    confirmed.mockRestore();
  });
});

describe('Then.UI.BusinessRefusal', () => {
  it('reads what the element shows by the callback given, with the values of the phrase', async () => {
    const { BusinessRefusal, facts } = captor();
    const read: unknown[] = [];

    BusinessRefusal('the cancellation is refused: {reason:string}').notifiedBy(AccountPage.tooLate, within('1s'), (notices, named) => {
      read.push(notices, named);
    });
    await (facts[0]?.[3] as (rows: unknown, named: unknown) => unknown)([{ text: 'Too late' }], { reason: 'Too late' });

    expect(facts[0]?.[2]).toEqual(within('1s'));
    expect(read).toEqual([[{ text: 'Too late' }], { reason: 'Too late' }]);
  });

  it('checks a refusal told by an element on the element shown, within five seconds unless told otherwise', () => {
    const { BusinessRefusal, facts } = captor();
    const tooLate = AccountPage.tooLate;

    BusinessRefusal('the cancellation is refused').notifiedBy(tooLate);
    BusinessRefusal('the cancellation is refused at once').notifiedBy(tooLate, within('1s'));

    expect(facts.map((fact) => [fact[0], fact[1], fact[2]])).toEqual([
      ['the cancellation is refused', tooLate, within('5s')],
      ['the cancellation is refused at once', tooLate, within('1s')],
    ]);
    expect(() => (facts[0]?.[3] as (rows: unknown) => void)([])).toThrow('Expected at least one element');
    expect(() => (facts[0]?.[3] as (rows: unknown) => void)([{ text: 'Too late' }])).not.toThrow();
  });

  it('checks a refusal told by a page on the route the browser reaches', () => {
    const { BusinessRefusal, facts } = captor();

    BusinessRefusal('the customer is sent back to the cart').notifiedBy(CartPage);

    expect(() => (facts[0]?.[3] as (rows: unknown) => void)([{ route: '/login' }])).toThrow("The route is not the page's /cart");
    expect(() => (facts[0]?.[3] as (rows: unknown) => void)([{ route: '/cart' }])).not.toThrow();
  });

  it('expects no refusal of access in the scenario that declares it: a gesture that fails there still fails the When', () => {
    const { BusinessRefusal, hooks } = captor();

    BusinessRefusal('the cancellation is refused').notifiedBy(AccountPage.tooLate);
    expectedRefusals.enter(['the cancellation is refused'], (text, pattern) => text === pattern);

    expect(hooks).toHaveLength(0);
    expect(expectedRefusals.swallows(new Error('the click failed'))).toBe(false);
  });
});

describe('Then.UI.AccessDenied on an element of a page', () => {
  const SessionPage = UI.page({
    route: '/session',
    scope: UI.by.css('main'),
    access: 'public',
    description: 'The session',
    elements: { adminTools: UI.components.button('Admin tools'), help: UI.components.link('Help'), banner: UI.components.section('Welcome') },
  });

  it('takes a button declared among the elements, written before any driver is plugged in', () => {
    forgetDrivers();
    const { AccessDenied, results, hooks } = captor();

    AccessDenied('the visitor sees no admin tools').hides(SessionPage.adminTools);
    AccessDenied('the visitor cannot follow the help').disables(SessionPage.help);
    hooks[0]!({ pickle: { steps: [{ text: 'the visitor sees no admin tools' }] } });

    expect(() => results[0]!.check()).toThrow('the refusal expected on the button "Admin tools", hidden, never came');
  });

  it('refuses an element that is only read, pointing to Then.Fact', () => {
    const { AccessDenied } = captor();

    expect(() => AccessDenied('the visitor sees no welcome').hides(SessionPage.banner as never)).toThrow('What a page only shows is checked by Then.Fact(…).not.shown(element, once.shown(anchor)).');
  });
});

describe('the callback of a notification', () => {
  it('is called on the world of the scenario, as that of a shown element is', async () => {
    const { BusinessRefusal, facts } = captor();
    const seen: unknown[] = [];
    BusinessRefusal('the order is refused').notifiedBy(AccountPage.denied, function (this: unknown) {
      seen.push(this);
    });
    const check = facts[0]!.at(-1) as (this: unknown, rows: unknown, named: unknown) => unknown;
    const world = { name: 'world' };

    await check.call(world, [{ text: 'refused' }], {});

    expect(seen).toEqual([world]);
  });
});

describe('the steps a refusal cut short', () => {
  it('are kept with their scenario, for its ways not to count as played', async () => {
    const ended: ((parameter: never) => Promise<void>)[] = [];
    const { AccessDenied, hooks } = captor((hook) => ended.push(hook));
    AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);

    hooks[0]!({ pickle: { steps: [{ text: 'the visitor cannot check out' }] } });
    expectedRefusals.noteCutStep('the visitor checks out');
    await ended[0]!({ pickle: { name: 'Refused', uri: 'a.feature', steps: [] } } as never);

    expect(snapshotCutSteps().map((record) => record.cutWaySteps)).toEqual([['the visitor checks out']]);
  });
});

describe('a phrase played through, then refused to another actor of the same scenario', () => {
  it('is not said cut short: its way was played to the end', () => {
    const { AccessDenied, hooks } = captor();
    AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);
    hooks[0]!({ pickle: { steps: [{ text: 'the visitor cannot check out' }] } });

    expectedRefusals.notePlayedStep('the visitor checks out');
    expectedRefusals.noteCutStep('the visitor checks out');

    expect(expectedRefusals.cutSteps()).toEqual([]);
  });
});
