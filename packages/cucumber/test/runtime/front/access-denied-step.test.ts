import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { within, type BrowserClient } from '@semantic-cucumber/system';
import { attachAccessDenied, attachBusinessRefusal, type ThenAccessDenied, type ThenBusinessRefusal } from '../../../src/runtime/front/access-denied-step';
import { expectedRefusals, forgetRefusals } from '../../../src/runtime/front/access-denied';
import { UI } from '../../../src/runtime/front/pages';

const CartPage = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: { checkOut: UI.components.button('Check out') } });
const LoginPage = UI.page({ route: '/login', scope: UI.by.css('main'), access: 'public', description: 'Sign in', elements: {} });

function captor() {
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
  attachAccessDenied(Then, (hook) => hooks.push(hook), (text, pattern) => text === pattern, () => undefined);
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
  async readStorage() {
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
} as unknown as BrowserClient;

beforeEach(() => {
  forgetRefusals(10);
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
    const denied = UI.components.element(UI.by.testId('denied'));

    AccessDenied('the customer is told it is not allowed').notifiedBy(denied);

    expect(facts[0]?.[1]).toBe(denied);
    await expect((facts[0]?.[3] as (rows: unknown) => Promise<void>)([])).rejects.toThrow();
    await (facts[0]?.[3] as (rows: unknown) => Promise<void>)([{ text: 'Not allowed' }]);
    expect(await expectedRefusals.confirmedRefusal()).toBeUndefined();
  });
});

describe('Then.UI.BusinessRefusal', () => {
  it('checks a refusal told by an element on the element shown, within five seconds unless told otherwise', () => {
    const { BusinessRefusal, facts } = captor();
    const tooLate = UI.components.element(UI.by.testId('too-late'));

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

    BusinessRefusal('the cancellation is refused').notifiedBy(UI.components.element(UI.by.testId('too-late')));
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

    expect(() => AccessDenied('the visitor sees no welcome').hides(SessionPage.banner as never)).toThrow('What a page only shows is checked by Then.Fact(…).not.shown(element).');
  });
});
