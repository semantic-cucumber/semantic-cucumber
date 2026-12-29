import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { UIActor } from '../../../src/runtime/actors/actor-acts';
import { HumanActor } from '../../../src/runtime/actors/actor';
import { FrontAnonymousActor, FrontHumanActor } from '../../../src/runtime/actors/front-actors';
import { makingGestures } from '../actors/screen-actor';
import { screenAccess } from '../../../src/runtime/front/screen-access';
import { UI } from '../../../src/runtime/front/pages';
import type { RoutedPage } from '../../../src/runtime/front/page/route-params';
import { UseCases } from '../../../src/runtime/use-cases/use-case';
import { frontActs } from '../../../src/runtime/front/front-acts';
import { uiOpenings } from '../../../src/runtime/use-cases/ui-openings';
import { pageLoading } from '../../../src/runtime/front/browser-spans';
import type { AnyObservable } from '../../../src/runtime/observation/observation';
import { currentObservation } from '../../../src/runtime/observation/current-observation';
import { noteChangeCheckedOn } from '../../../src/runtime/fact-checks/screen-occurrences';
import { browserSessions } from '../../../src/runtime/front/browser-session';
import { useSessionCapture } from '../../../src/runtime/actors/authentication';
import { builtByLibrary } from '../../built-by-library';

class Customer extends FrontHumanActor {}

const SignInPage = UI.page({
  route: '/sign-in',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The sign-in',
  elements: { signIn: UI.components.button('Sign in') },
});

/** Signs in through a page of its own, as an identity provider's would be, before the use case opens its page. */
class SigningInCustomer extends Customer {
  override async authenticate(): Promise<void> {
    await this.open(SignInPage);
    await this.click(SignInPage.signIn);
  }
}

const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The cart',
  elements: { total: UI.components.element(UI.by.testId('cart-total')), checkOut: UI.components.button('Check out') },
});

const OrderPage = UI.page({
  route: '/orders/:orderId',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'An order',
  elements: { status: UI.components.element(UI.by.testId('status')), cancel: UI.components.button('Cancel the order') },
});

function plugBrowser(replaced: Partial<Adapters.BrowserClient> = {}) {
  const visited: string[] = [];
  const clicked: Adapters.SerializedLocator[] = [];
  const client: Adapters.BrowserClient = {
    async open() {},
    async navigate(to) {
      visited.push(to);
    },
    async currentUrl() {
      return visited.at(-1) ?? 'about:blank';
    },
    async readLocalStorage() {
      return {};
    },
    async snapshot(projection) {
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return false;
    },
    async click(locator) {
      clicked.push(locator);
    },
    async fill() {},
    async select() {},
    async close() {},
    ...replaced,
  };
  useDrivers({ browser: Drivers.browser(client) });
  return { visited: () => visited, clicked: () => clicked };
}

const newCustomer = () => makingGestures(new Customer('customer', 'customer'));

afterEach(() => {
  forgetDrivers();
  screenAccess.forget();
});

describe('an actor of a back playing a use case of the screen', () => {
  class Clerk extends HumanActor {}

  it.each(['public', 'login'] as const)('is refused before any gesture, the import to write said, its access being %s', async (access) => {
    const browser = plugBrowser();
    const openCart = UseCases.create({ description: 'Open the cart', ui: { access, exec: (shopper) => shopper.open(CartPage) } });

    await expect(new Clerk('Alice', 'clerk').performs(openCart)).rejects.toThrow(
      'Alice (Clerk) cannot play "Open the cart", a use case of the screen, because an actor of a back makes no gesture. ' +
        "Import the actors from the entry of the front: import { Actors } from '@semantic-cucumber/cucumber/front';",
    );
    expect(browser.visited()).toEqual([]);
  });
});

describe('an actor opening a page', () => {
  it('opens a page without parameters on its route', async () => {
    const browser = plugBrowser();

    await newCustomer().open(CartPage);

    expect(browser.visited()).toEqual(['/cart']);
  });

  it('opens its page inside one load, told before the browser goes there and after it arrived', async () => {
    const browser = plugBrowser();
    const said: string[] = [];
    let listening = true;
    pageLoading.watched({
      spanStarts: async () => void (listening && said.push(`starts at ${browser.visited().length}`)),
      spanEnds: async () => void (listening && said.push(`ends at ${browser.visited().length}`)),
    });

    await newCustomer().open(CartPage);
    listening = false;

    expect(said).toEqual(['starts at 0', 'ends at 1']);
  });

  it('fills the parameters its route names', async () => {
    const browser = plugBrowser();

    await newCustomer().open(OrderPage, { orderId: 'o-1001' });

    expect(browser.visited()).toEqual(['/orders/o-1001']);
  });

  it('names the page and the parameter a call leaves out', async () => {
    plugBrowser();
    const loose: RoutedPage = OrderPage;

    await expect(newCustomer().open(loose, {})).rejects.toThrow('The page "An order" opens on /orders/:orderId: give its orderId');
  });

  // Opened with a key its route does not name, the page would open without it, and the scenario test another screen.
  it('refuses a key its route does not name, and says to give it as a query', async () => {
    const browser = plugBrowser();
    const loose: RoutedPage = OrderPage;

    await expect(newCustomer().open(loose, { orderId: 'o-1001', tab: 'lines' })).rejects.toThrow(
      'The page "An order" opens on /orders/:orderId, which names no :tab. Give it as a query, as in open(page, { orderId: … }, { query: { tab: … } }).',
    );
    expect(browser.visited()).toEqual([]);
  });

  it('opens the page with the query given, encoded, after the parameters of its route', async () => {
    const browser = plugBrowser();

    await newCustomer().open(OrderPage, { orderId: 'o-1001' }, { query: { tab: 'lines & taxes', page: 2 } });
    await newCustomer().open(CartPage, {}, { query: { coupon: 'WINTER' } });

    expect(browser.visited()).toEqual(['/orders/o-1001?tab=lines+%26+taxes&page=2', '/cart?coupon=WINTER']);
  });

  it('asks the compiler for the parameters of the route', () => {
    const customer = newCustomer();
    // @ts-expect-error the route names :orderId
    void (() => customer.open(OrderPage));
    // @ts-expect-error the cart takes no parameter
    void (() => customer.open(CartPage, { orderId: 'o-1' }));
    expect(true).toBe(true);
  });
});

describe('a use case of the screen', () => {
  const cancelOrder = UseCases.create({
    description: 'Cancel an order',
    ui: {
      access: 'authenticated',
      exec: async (customer, { orderId }: { orderId: string }) => {
        await customer.open(OrderPage, { orderId });
        await customer.click(OrderPage.cancel);
        return orderId;
      },
    },
  });

  it('plays its exec with the actor and the arguments the step gives', async () => {
    const browser = plugBrowser();
    const customer = newCustomer();

    await customer.performs(cancelOrder, { orderId: 'o-1001' });

    expect(browser.visited()).toEqual(['/orders/o-1001']);
    expect(browser.clicked()).toHaveLength(1);
    expect(customer.resultOf(cancelOrder)).toBe('o-1001');
  });

  it('refuses a gesture made before the exec opens a page', async () => {
    plugBrowser();
    const checkOut = UseCases.create({
      description: 'Check out',
      ui: { access: 'authenticated', exec: (customer) => customer.click(CartPage.checkOut) },
    });

    await expect(newCustomer().performs(checkOut)).rejects.toThrow(
      'The use case "Check out" makes a gesture before opening a page: start its exec with customer.open(<page>)',
    );
  });

  it('lets a gesture outside any use case act on the page already open', async () => {
    const browser = plugBrowser();

    await newCustomer().click(CartPage.checkOut);

    expect(browser.clicked()).toHaveLength(1);
  });

  it('plays the trigger a step chooses among several', async () => {
    const browser = plugBrowser();
    const placeOrder = UseCases.create({
      description: 'Place an order',
      ui: {
        fromCart: { access: 'authenticated', exec: (customer) => customer.open(CartPage) },
        fromOrder: { access: 'authenticated', exec: (customer, { orderId }: { orderId: string }) => customer.open(OrderPage, { orderId }) },
      },
    });

    await newCustomer().performs(placeOrder.by('fromOrder'), { orderId: 'o-7' });

    expect(browser.visited()).toEqual(['/orders/o-7']);
  });

  it('refuses an entry that does not say who may play it', () => {
    expect(() =>
      UseCases.create({
        description: 'Check out',
        // @ts-expect-error access is required
        ui: { exec: (customer) => customer.open(CartPage) },
      }),
    ).toThrow(`The use case "Check out" does not say who may play it: write access: 'authenticated', 'restricted', 'public' or 'login'.`);
  });

  it('refuses a screen whose entries declare different accesses', () => {
    expect(() =>
      UseCases.create({
        description: 'Place an order',
        ui: {
          fromCart: { access: 'authenticated', exec: (customer) => customer.open(CartPage) },
          fromOrder: { access: 'restricted', exec: (customer, { orderId }: { orderId: string }) => customer.open(OrderPage, { orderId }) },
        },
      }),
    ).toThrow(`The use case "Place an order" gives its entries different accesses (fromCart authenticated, fromOrder restricted). Give every entry the same access, since a gesture has one whichever way the actor reaches it.`);
  });

  it('refuses a use case that is both a route and a screen', () => {
    expect(() =>
      UseCases.create({
        description: 'Check out',
        http: { route: { method: 'POST', path: '/checkout' }, access: 'authenticated', exec: (http: { call: () => Promise<unknown> }) => http.call() },
        ui: { access: 'authenticated', exec: (customer: UIActor) => customer.open(CartPage) },
      } as never),
    ).toThrow('The use case "Check out" has both an http and a ui entry: a front and a back use case are two use cases.');
  });
});

describe('the gestures a use case of the screen plays, told to the judgement of the effects', () => {
  afterEach(() => frontActs.watch([], []));

  // What the page writes as it loads is the arrival's: only what follows the open is the gesture's.
  it('tells the gesture of the use case after its page opened, apart from what the opening wrote', async () => {
    const browser = plugBrowser();
    let kept = 'absent';
    const viewed = builtByLibrary({ name: 'storage:tab.recentlyViewed', form: 'state', readsPresent: true, mark: async () => kept, since: async () => kept, fingerprint: async () => kept }) as AnyObservable;
    const cart = builtByLibrary({ name: 'storage:shop.cart', form: 'state', readsPresent: true, mark: async () => null, since: async () => null, fingerprint: async () => `${browser.clicked().length}` }) as AnyObservable;
    const checkOut = UseCases.create({
      description: 'Check out',
      ui: {
        access: 'authenticated',
        exec: async (customer) => {
          await customer.open(CartPage);
          await customer.click(CartPage.checkOut);
        },
      },
    });
    frontActs.watch([], [viewed, cart]);
    frontActs.enterStep(true);

    kept = 'desk-lamp';
    await newCustomer().performs(checkOut);
    frontActs.enterStep(false);

    expect(await frontActs.sort([{ system: viewed, delta: kept }, { system: cart, delta: null }])).toEqual({
      holes: [{ system: cart, delta: null }],
      others: [{ system: viewed, delta: kept }],
    });
  });

  it('tells a gesture outside a use case as one, so that its effects are claimed by nobody', async () => {
    plugBrowser();
    const mail = builtByLibrary({ name: 'mail:outbox', form: 'journal', mark: async () => 0, since: async () => ['a mail'] }) as AnyObservable;
    frontActs.watch([mail], []);
    frontActs.enterStep(true);

    await newCustomer().open(CartPage);
    frontActs.enterStep(false);

    expect(await frontActs.sort([{ system: mail, delta: ['a mail'] }])).toEqual({ holes: [], others: [{ system: mail, delta: ['a mail'] }] });
  });
});

describe('the screen a use case of the screen starts its gesture on', () => {
  afterEach(() => {
    frontActs.watch([], []);
    currentObservation.reset();
    browserSessions.forget();
    useSessionCapture(undefined);
  });

  /** A page journal of toasts, fed as the page loads, renders once its calls are done, then answers the gesture. */
  async function toastsAfter(exec: (customer: UIActor) => Promise<void>, { inAWhen = true, checked = true, customer = newCustomer() } = {}): Promise<unknown> {
    const toasts: string[] = [];
    const journal = builtByLibrary({ name: 'dom:layout::toasts', form: 'journal', semanticFamily: 'shown', mark: async () => toasts.length, since: async (mark: number) => toasts.slice(mark) }) as unknown as AnyObservable;
    let rendering: Promise<void> = Promise.resolve();
    let token: Record<string, string> = {};
    useSessionCapture(browserSessions.capture);
    plugBrowser({
      navigate: async () => {
        toasts.push('loaded');
        rendering = new Promise((resolve) => setTimeout(() => resolve(void toasts.push('rendered')), 20));
      },
      settled: () => rendering,
      click: async (locator) => {
        if (!('name' in locator) || locator.name !== 'Sign in') return void toasts.push('saved');
        token = { token: 'customer' };
        toasts.push('signed in');
      },
      readSession: async () => ({ cookies: {}, localStorage: {}, sessionStorage: token }),
      applySession: async () => {},
      removeSession: async () => {},
    });
    const useCase = UseCases.create({ description: 'Save', ui: { access: 'public', exec } });
    if (checked) noteChangeCheckedOn(journal);
    currentObservation.watch([journal]);
    currentObservation.openedPage.checkTheScreenOf([journal]);
    await currentObservation.enterActionGroup();
    frontActs.watch([journal], []);
    frontActs.enterStep(inAWhen);
    await customer.performs(useCase);
    frontActs.enterStep(false);
    await rendering;
    return currentObservation.delta(journal);
  }

  it('is the page as it stands once its calls are done, when the use case opens it then makes its gesture', async () => {
    expect(await toastsAfter(async (customer) => {
      await customer.open(CartPage);
      await customer.click(CartPage.checkOut);
    })).toEqual(['saved']);
  });

  // The sign-in prepares the actor, as a Given would: its page and its gestures are nobody's act.
  it('is the page its use case opened, not the one its actor signed in on at its first gesture', async () => {
    expect(await toastsAfter(async (customer) => {
      await customer.open(CartPage);
      await customer.click(CartPage.checkOut);
    }, { customer: makingGestures(new SigningInCustomer('customer', 'customer')) })).toEqual(['saved']);
  });

  it('is the same for a page reached by navigate', async () => {
    expect(await toastsAfter(async (customer) => {
      await customer.navigate('/cart');
      await customer.click(CartPage.checkOut);
    })).toEqual(['saved']);
  });

  it('leaves to a use case that only opens its page what the page shows as it loads', async () => {
    expect(await toastsAfter(async (customer) => customer.open(CartPage))).toEqual(['loaded', 'rendered']);
  });

  // The page is waited for whatever the scenario checks: what it writes while loading must not read as the gesture's.
  it('is the start of the act when no phrase of the scenario checks a change of the screen, the gesture made on the settled page', async () => {
    expect(await toastsAfter(async (customer) => {
      await customer.open(CartPage);
      await customer.click(CartPage.checkOut);
    }, { checked: false })).toEqual(['loaded', 'rendered', 'saved']);
  });

  // A page writes once its calls are done, after the browser said it was there.
  it('holds the use case to what its gesture wrote, not to what its page wrote while it was still loading', async () => {
    const kept = { viewed: 'absent', cart: 'absent' };
    const keyOf = (name: string, read: () => string) => builtByLibrary({ name, form: 'state', readsPresent: true, mark: async () => read(), since: async () => read(), fingerprint: async () => read() }) as unknown as AnyObservable;
    const viewed = keyOf('storage:tab.recentlyViewed', () => kept.viewed);
    const cart = keyOf('storage:shop.cart', () => kept.cart);
    let loading: Promise<void> = Promise.resolve();
    useSessionCapture(browserSessions.capture);
    plugBrowser({
      navigate: async () => {
        loading = new Promise((resolve) => setTimeout(() => resolve(void (kept.viewed = 'desk-lamp')), 20));
      },
      settled: () => loading,
      click: async () => void (kept.cart = 'desk-lamp'),
      readSession: async () => ({ cookies: {}, localStorage: {}, sessionStorage: {} }),
      applySession: async () => {},
      removeSession: async () => {},
    });
    const addToCart = UseCases.create({
      description: 'Add to cart',
      ui: {
        access: 'public',
        exec: async (customer: UIActor) => {
          await customer.open(CartPage);
          await customer.click(CartPage.checkOut);
        },
      },
    });
    currentObservation.watch([]);
    await currentObservation.enterActionGroup();
    frontActs.watch([], [viewed, cart]);
    frontActs.enterStep(true);

    await newCustomer().performs(addToCart);
    frontActs.enterStep(false);

    expect(await frontActs.sort([{ system: cart, delta: ['moved'] }, { system: viewed, delta: ['moved'] }])).toEqual({
      holes: [{ system: cart, delta: ['moved'] }],
      others: [{ system: viewed, delta: ['moved'] }],
    });
  });

  it('is the start of the act for a use case played by a Given', async () => {
    expect(await toastsAfter(async (customer) => {
      await customer.open(CartPage);
      await customer.click(CartPage.checkOut);
    }, { inAWhen: false })).toEqual(['loaded', 'saved', 'rendered']);
  });
});

describe('the failure of a navigation the sign-in of an actor just preceded', () => {
  afterEach(() => {
    browserSessions.forget();
    useSessionCapture(undefined);
  });

  /** A browser whose sign-in leaves a token, and whose navigations to `failing` fail as a redirection would make them. */
  function signingInBrowser(failing: string, { clickFails = false } = {}) {
    let token: Record<string, string> = {};
    useSessionCapture(browserSessions.capture);
    plugBrowser({
      navigate: async (to) => {
        if (to === failing) throw new Error(`page.goto: net::ERR_ABORTED at ${to}`);
      },
      click: async (locator) => {
        if ('name' in locator && locator.name === 'Sign in') token = { token: 'customer' };
        else if (clickFails) throw new Error('locator.click: Timeout 30000ms exceeded.');
      },
      readSession: async () => ({ cookies: {}, localStorage: {}, sessionStorage: token }),
      applySession: async () => {},
      removeSession: async () => {},
    });
  }

  const checkOut = (exec: (customer: UIActor) => Promise<void>) => UseCases.create({ description: 'Check out', ui: { access: 'public', exec } });

  // The same navigation fails when the application is not started: the note must not read as the diagnosis.
  it('says, after the error, that if a redirect caused it the sign-in returned too early, and how to wait for it', async () => {
    signingInBrowser('/cart');

    const failure = new SigningInCustomer('customer', 'customer').performs(checkOut((customer) => customer.open(CartPage)));

    await expect(failure).rejects.toThrow(/ERR_ABORTED at \/cart\nIf this error comes from a redirect .*authenticate\(\).*waitFor/s);
  });

  it('says it once, for a navigation of the sign-in itself', async () => {
    signingInBrowser('/sign-in');

    const error = await new SigningInCustomer('customer', 'customer').performs(checkOut((customer) => customer.open(CartPage))).catch((caught: Error) => caught);

    expect((error as Error).message.match(/waitFor/g)).toHaveLength(1);
  });

  it('says nothing of a sign-in for a navigation no sign-in preceded', async () => {
    signingInBrowser('/cart');

    await expect(newCustomer().performs(checkOut((customer) => customer.open(CartPage)))).rejects.toThrow(/^page\.goto: net::ERR_ABORTED at \/cart$/);
  });

  it('says nothing of a sign-in for a gesture of the sign-in that is no navigation, though a navigation started it', async () => {
    let token: Record<string, string> = {};
    useSessionCapture(browserSessions.capture);
    plugBrowser({
      click: async () => {
        throw new Error('locator.click: Timeout 30000ms exceeded.');
      },
      readSession: async () => ({ cookies: {}, localStorage: {}, sessionStorage: token }),
      applySession: async () => {},
      removeSession: async () => {},
    });

    await expect(new SigningInCustomer('customer', 'customer').performs(checkOut((customer) => customer.open(CartPage)))).rejects.toThrow(
      /^locator\.click: Timeout 30000ms exceeded\.$/,
    );
  });

  it('gives once the advice of a sign-in that left nothing visible, which says it already', async () => {
    useSessionCapture(browserSessions.capture);
    plugBrowser({ readSession: async () => ({ cookies: {}, localStorage: {}, sessionStorage: {} }), applySession: async () => {}, removeSession: async () => {} });

    const error = await new SigningInCustomer('customer', 'customer').performs(checkOut((customer) => customer.open(CartPage))).catch((caught: Error) => caught);

    expect((error as Error).message.match(/waitFor/g)).toHaveLength(1);
  });

  it('says nothing of a sign-in for a gesture that is no navigation', async () => {
    signingInBrowser('/nowhere', { clickFails: true });

    const failure = new SigningInCustomer('customer', 'customer').performs(
      checkOut(async (customer) => {
        await customer.open(CartPage);
        await customer.click(CartPage.checkOut);
      }),
    );

    await expect(failure).rejects.toThrow(/^locator\.click: Timeout 30000ms exceeded\.$/);
  });
});

describe('the use case of the screen being played', () => {
  it('is the one whose exec runs, and none once it ended', async () => {
    plugBrowser();
    let during: string | undefined;
    const checkOut = UseCases.create({
      description: 'Check out',
      ui: {
        access: 'authenticated',
        exec: async (customer) => {
          await customer.open(CartPage);
          during = uiOpenings.playing();
        },
      },
    });

    await newCustomer().performs(checkOut);

    expect([during, uiOpenings.playing()]).toEqual(['Check out', undefined]);
  });
});

describe('a use case of the screen declared as a sign-in', () => {
  const LoginPage = UI.page({ route: '/login', scope: UI.by.css('main'), access: 'public', description: 'Sign in', elements: { signIn: UI.components.button('Sign in') } });

  // The application stores its token when the sign-in answers: the click that sends the form places it here.
  function plugSigningBrowser() {
    const storage: Record<string, string> = {};
    const client: Adapters.BrowserClient = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/login';
      },
      async readLocalStorage() {
        return { ...storage };
      },
      async readSession() {
        return { cookies: {}, localStorage: { ...storage } };
      },
      async applySession() {},
      async removeSession() {},
      async snapshot(projection) {
        return { subject: projection.subject, items: [] };
      },
      async isVisible() {
        return false;
      },
      async click() {
        storage.token = 'token-of-alice';
      },
      async fill() {},
      async select() {},
      async close() {},
    };
    useDrivers({ browser: Drivers.browser(client) });
  }

  const signInThrough = (access: 'login' | 'public') =>
    UseCases.create({
      description: 'Sign in',
      ui: {
        access,
        exec: async (visitor: UIActor) => {
          await visitor.open(LoginPage);
          await visitor.click(LoginPage.signIn);
        },
      },
    });

  it('takes the visitor for signed in once the application placed its session', async () => {
    plugSigningBrowser();

    await new FrontAnonymousActor('visitor', 'visitor').performs(signInThrough('login'));
    await screenAccess.settle();

    expect(screenAccess.actingNow()).toEqual({ actor: 'visitor', authenticated: true, throughSignIn: true });
  });

  it('never guesses a sign-in from a use case that does not declare one', async () => {
    plugSigningBrowser();

    await new FrontAnonymousActor('visitor', 'visitor').performs(signInThrough('public'));
    await screenAccess.settle();

    expect(screenAccess.actingNow()).toEqual({ actor: 'visitor', authenticated: false });
  });
});
