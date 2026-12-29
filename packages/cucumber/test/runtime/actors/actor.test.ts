import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Actor } from '../../../src/runtime/actors/actor';
import { identityOf } from '../../../src/runtime/actors/actor-identity';
import { FrontHumanActor } from '../../../src/runtime/actors/front-actors';
import { screenActor } from './screen-actor';
import { ActorRegistry, ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { enteringActors } from '../../../src/runtime/actors/actor-parameter';
import { CurrentActors } from '../../../src/runtime/actors/current-actors';
import { UI } from '../../../src/runtime/front/pages';

import { librarySlotTypes } from '../../../src/runtime/actors/actor-slot-types';
import { gestureClock } from '../../../src/runtime/actors/gesture-clock';

class Customer extends Actor {
  private token = 'jeton-complet';

  authenticateWith(access: string): void {
    this.token = access === 'restricted' ? 'jeton-restreint' : 'jeton-complet';
  }

  authorization(): string {
    return this.token;
  }
}

class Merchandiser extends Actor {}

function types() {
  const registry = new ActorTypeRegistry();
  registry.define('customer', Customer);
  registry.define('merchandiser', Merchandiser);
  return registry;
}

describe('ActorRegistry', () => {
  it('instantiates the class declared for the type', () => {
    const actor = new ActorRegistry(types()).resolve('customer');

    expect(actor).toBeInstanceOf(Customer);
    expect(actor.type).toBe('customer');
  });

  // A classic suite names no actor, it writes "a customer calls…": one actor per type and scenario is the
  // right grain.
  it('returns the same instance for the same type', () => {
    const registry = new ActorRegistry(types());

    expect(registry.resolve('customer')).toBe(registry.resolve('customer'));
  });

  it('tells an actor designated by its type from a named actor', () => {
    const registry = new ActorRegistry(types());
    const unnamed = registry.resolve('customer');
    const alice = registry.create('Alice', types().get('customer')!);

    expect(identityOf(unnamed).unnamed).toBe(true);
    expect(identityOf(alice).unnamed).toBe(false);
    expect(alice.name).toBe('Alice');
    expect(alice.type).toBe('customer');
  });

  // No way to know which class to instantiate: say so rather than return an empty actor that fails three steps later.
  it('refuses a name nothing introduced, saying what to write', () => {
    expect(() => new ActorRegistry(types()).resolve('Alice')).toThrow(
      /"Alice" is not introduced by any step/,
    );
    expect(() => new ActorRegistry(types()).resolve('Alice')).toThrow(/customer, merchandiser/);
  });

  it('finds a named actor once introduced', () => {
    const registry = new ActorRegistry(types());
    const alice = registry.create('Alice', types().get('customer')!);

    expect(registry.resolve('Alice')).toBe(alice);
  });

  // A second introduction would erase the state set in between.
  it('refuses to introduce the same actor twice', () => {
    const registry = new ActorRegistry(types());
    registry.create('Alice', types().get('customer')!);

    expect(() => registry.create('Alice', types().get('merchandiser')!)).toThrow(/already introduced/);
  });
});

describe('Actor as a class', () => {
  // State lives in the instance: a step can change it without overwriting anything, unlike a bag of properties.
  it('carries its state from one step to the next', () => {
    const registry = new ActorRegistry(types());
    const alice = registry.create('Alice', types().get('customer')!) as Customer;

    expect(alice.authorization()).toBe('jeton-complet');
    alice.authenticateWith('restricted');

    expect((registry.resolve('Alice') as Customer).authorization()).toBe('jeton-restreint');
  });
});

describe('librarySlotTypes — the actor types of sentences', () => {
  function catalog(registry = types()) {
    const current = new CurrentActors();
    return { current, slots: librarySlotTypes({ types: registry, enter: enteringActors(registry, current) }) };
  }

  it('{actor} matches declared types, then proper names', () => {
    expect(catalog().slots.get('actor')?.regexps).toEqual(['merchandiser|customer|[A-Z][A-Za-z0-9_-]*']);
  });

  it('{actorType} matches only declared types and returns the type', () => {
    const { slots } = catalog();

    expect(slots.get('actorType')?.regexps).toEqual(['merchandiser|customer']);
    expect((slots.get('actorType')?.resolve('merchandiser', {}) as { name: string }).name).toBe('merchandiser');
  });

  it('{actorName} returns the name, not the actor, for the introducing sentence', () => {
    expect(catalog().slots.get('actorName')?.resolve('Alice', {})).toBe('Alice');
  });

  it('makes each declared type a slot type that returns an actor', () => {
    const customer = catalog().slots.get('customer');

    expect(customer?.actor).toBe(true);
    expect(customer?.resolve('customer', {})).toBeInstanceOf(Customer);
  });

  it('isolates actors per World', () => {
    const actor = catalog().slots.get('actor');
    const first = {};
    const second = {};

    expect(actor?.resolve('merchandiser', first)).toBe(actor?.resolve('merchandiser', first));
    expect(actor?.resolve('merchandiser', first)).not.toBe(actor?.resolve('merchandiser', second));
  });

  it('hands the current World registry to Actors.create', () => {
    const { slots, current } = catalog();
    const world = {};

    slots.get('actorName')?.resolve('Alice', world);
    const resolved = slots.get('actor')?.resolve('customer', world) as Actor;

    expect(current.require().all()).toContain(resolved);
  });

  describe('with no declared type', () => {
    it('throws at the sentence naming an actor, saying how to declare it', () => {
      expect(() => catalog(new ActorTypeRegistry()).slots.get('actor')?.resolve('the support agent', {})).toThrow(
        /"the support agent" names an actor, and no actor type is declared/,
      );
    });

    it('matches any actor, so the sentence reaches that message', () => {
      const actor = catalog(new ActorTypeRegistry()).slots.get('actor');

      expect(new RegExp(`^(?:${actor?.regexps[0]})$`).test('the support agent')).toBe(true);
    });
  });
});

describe('CurrentActors', () => {
  it('says what is missing when no registry was handed over', () => {
    expect(() => new CurrentActors().require()).toThrow(/\{actorName\} and \{actorType\}/);
  });
});

describe('assignRoles', () => {
  // The only thing an `ActorHasRoles` without a callback triggers.
  it('replaces the actor’s role list', () => {
    const alice = new Customer('Alice', 'customer');

    identityOf(alice).assignRoles(['support', 'warehouse']);

    expect(identityOf(alice).roles).toEqual(['support', 'warehouse']);
  });

  it('starts from an empty list by default', () => {
    expect(identityOf(new Merchandiser('Bob', 'merchandiser')).roles).toEqual([]);
  });

  // An actor whose role is held by an API sets it asynchronously: the lib awaits what `assignRoles` returns.
  it('honors an asynchronous override', async () => {
    class Async extends Actor {
      applied?: readonly string[];
      protected override async assignRoles(roles: readonly string[]): Promise<void> {
        await Promise.resolve();
        this.applied = roles;
        this.roles = [...roles];
      }
    }
    const zoe = new Async('Zoe', 'customer');

    await identityOf(zoe).assignRoles(['buyer']);

    expect(zoe.applied).toEqual(['buyer']);
    expect(identityOf(zoe).roles).toEqual(['buyer']);
  });

  // Left under the former name, an override would never be called: `ActorHasRoles` would pass and mock nothing.
  it('refuses an actor still declaring hasRoles, naming its new name', () => {
    class Former extends Actor {
      hasRoles(): void {}
    }

    expect(() => new ActorTypeRegistry().define('member', Former)).toThrow(/hasRoles\(\)[\s\S]*assignRoles\(\)/);
  });
});

describe('Actor — UI gestures', () => {
  function fakeBrowser(visibleOf: (locator: Adapters.SerializedLocator) => number = () => 1) {
    const clicks: Adapters.SerializedLocator[] = [];
    const fills: { locator: Adapters.SerializedLocator; value: string }[] = [];
    const selects: { locator: Adapters.SerializedLocator; option: string | readonly string[] }[] = [];
    let current = 'http://localhost:4201/';
    const client: Adapters.BrowserClient = {
      async open() {},
      async navigate(to) {
        current = to;
      },
      async currentUrl() {
        return current;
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
      async countVisible(locator) {
        return visibleOf(locator);
      },
      async click(locator) {
        clicks.push(locator);
      },
      async fill(locator, value) {
        fills.push({ locator, value });
      },
      async select(locator, option) {
        selects.push({ locator, option });
      },
      async dragTo(source, destination) {
        clicks.push(source, destination);
      },
      async close() {},
    };
    return {
      client,
      clicks: () => clicks,
      fills: () => fills,
      selects: () => selects,
      urlNow: () => current,
    };
  }

  afterEach(() => forgetDrivers());

  // Provided by the lib on every actor, delegating to the plugged driver: the corpus declares nothing.
  it('navigates through the plugged browser driver', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').navigate('/warehouse/wh-1');

    expect(spy.urlNow()).toBe('/warehouse/wh-1');
  });

  it('clicks a target, passing on its semantic locator', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const target = UI.by.role('button', { name: 'Configure' });

    await screenActor('front').click(target);

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'button', name: 'Configure' }]);
  });

  // Acting on the first of several would make the test depend on the order the page shows them in.
  it('refuses to click one of several elements its locator finds, and clicks none', async () => {
    const spy = fakeBrowser(() => 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(screenActor('front').click(UI.by.role('button', 'Remove'))).rejects.toThrow('The button "Remove" matches 2 elements on screen.');
    expect(spy.clicks()).toEqual([]);
  });

  it('refuses to drag onto one of several places its destination finds', async () => {
    const spy = fakeBrowser((locator) => (locator.kind === 'css' && locator.value === '.slot' ? 3 : 1));
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(screenActor('front').dragTo(UI.by.css('.photo'), UI.by.css('.slot'))).rejects.toThrow('The element css ".slot" matches 3 elements on screen.');
    expect(spy.clicks()).toEqual([]);
  });

  // Checking reads the box first and does nothing when it is checked already: read on the first of two, by chance.
  it('refuses to check one of two boxes its declaration finds, and clicks none', async () => {
    const spy = fakeBrowser(() => 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(screenActor('front').check(UI.components.checkbox('Gift wrapping'))).rejects.toThrow('matches 2 elements on screen');
    expect(spy.clicks()).toEqual([]);
  });

  it('fills a value into a target designated by locator', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const field = UI.by.label('Nom');

    await screenActor('front').fill(field, 'Alice');

    expect(spy.fills()).toEqual([{ locator: { kind: 'label', value: 'Nom' }, value: 'Alice' }]);
  });

  it('picks an option of a select a locator names', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, snapshot: async (projection) => ({ subject: projection.subject, items: [{ options: [{ value: 'RIBBON', label: 'Ribbon' }], multiple: false }] }) }) });
    const editor = UI.by.testId('gift-wrap-select');

    await screenActor('front').choose(editor, 'RIBBON');

    expect(spy.selects()).toEqual([{ locator: { kind: 'testId', value: 'gift-wrap-select' }, option: 'RIBBON' }]);
  });

  const dropdownShowing = (read: object) => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, snapshot: async (projection) => ({ subject: projection.subject, items: [read] }) }) });
    return spy;
  };

  const toppings = UI.page({
    route: '/pizza',
    scope: UI.by.css('main'),
    access: 'public',
    description: 'A pizza',
    elements: { toppings: UI.components.dropdown('Toppings', { multiple: true }) },
  }).toppings;

  const OFFERED = [
    { value: 'cheese', label: 'Cheese' },
    { value: 'ham', label: 'Ham' },
  ];

  it('gives a dropdown declared multiple the whole list at once', async () => {
    const spy = dropdownShowing({ options: OFFERED });

    await screenActor('front').choose(toppings, ['cheese', 'Ham']);

    expect(spy.selects()).toEqual([{ locator: { kind: 'label', value: 'Toppings' }, option: ['cheese', 'Ham'] }]);
  });

  it('empties the selection of a dropdown given an empty list', async () => {
    const spy = dropdownShowing({ options: OFFERED });

    await screenActor('front').choose(toppings, []);

    expect(spy.selects().map(({ option }) => option)).toEqual([[]]);
  });

  it('waits for the options of a dropdown as long as a gesture waits, past the time a reading settles', async () => {
    const spy = fakeBrowser();
    const filledAt = Date.now() + 2_300;
    const snapshot: Adapters.BrowserClient['snapshot'] = async (projection) => ({ subject: projection.subject, items: [{ options: Date.now() < filledAt ? [] : OFFERED }] });
    useDrivers({ browser: Drivers.browser({ ...spy.client, gestureTimeout: 10_000, snapshot }) });

    await screenActor('front').choose(toppings, ['ham']);

    expect(spy.selects()).toHaveLength(1);
  });

  it('chooses nothing in a dropdown whose choice cannot be read, and says why', async () => {
    const spy = dropdownShowing({ unreadableChoices: 'its <select> allows only one choice.' });

    await expect(screenActor('front').choose(toppings, ['cheese'])).rejects.toThrow('choose "cheese": its <select> allows only one choice.');
    expect(spy.selects()).toEqual([]);
  });

  it('gives a select a locator names what is asked, one choice or several', async () => {
    const spy = dropdownShowing({ options: OFFERED, multiple: true });

    await screenActor('front').choose(UI.by.label('Toppings'), ['ham', 'Cheese']);

    expect(spy.selects()).toEqual([{ locator: { kind: 'label', value: 'Toppings' }, option: ['ham', 'Cheese'] }]);
  });

  it('chooses nothing where a locator names a list of one choice and several are given', async () => {
    const spy = dropdownShowing({ options: OFFERED, multiple: false });

    await expect(screenActor('front').choose(UI.by.label('Toppings'), ['ham', 'cheese'])).rejects.toThrow(
      'choose "ham", "cheese": this <select> takes one choice, and 2 were given.',
    );
    expect(spy.selects()).toEqual([]);
  });

  // A sign the application is ready, which the next gesture's own target cannot give: shown before the application answers it.
  it('waits for a target to be shown, through the client, without acting on it', async () => {
    const awaited: Adapters.SerializedLocator[] = [];
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, waitFor: async (locator) => void awaited.push(locator) }) });

    await screenActor('front').waitFor(UI.by.role('button', { name: 'Run' }));

    expect(awaited).toEqual([{ kind: 'role', role: 'button', name: 'Run' }]);
    expect(spy.clicks()).toEqual([]);
  });

  // A key press acts on the focused element: the target of the next press is given, not reached through the tab order.
  it('gives the focus to a target, through the client, without clicking it', async () => {
    const focused: Adapters.SerializedLocator[] = [];
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, focus: async (locator) => void focused.push(locator) }) });

    await screenActor('front').focus(UI.by.role('button', { name: 'Run' }));

    expect(focused).toEqual([{ kind: 'role', role: 'button', name: 'Run' }]);
    expect(spy.clicks()).toEqual([]);
  });

  it('tells the pace of its step each gesture it plays, by what it acts on', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').click(UI.by.role('button', { name: 'Pay' }));

    expect(gestureClock.last().gesture).toBe('click the button "Pay"');
  });

  // A clear error rather than silence; a back corpus without a browser simply never calls these gestures.
  it('throws when no browser driver is plugged', async () => {
    await expect(screenActor('front').navigate('/x')).rejects.toThrow(/No "browser" driver/);
  });
});

describe('Actor — expanding an element', () => {
  function browserShowing(expanded: boolean | null, renderedAfterReads = 0) {
    const clicks: Adapters.SerializedLocator[] = [];
    let reads = 0;
    const client: Adapters.BrowserClient = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readLocalStorage() {
        return {};
      },
      async snapshot(projection) {
        reads += 1;
        return { subject: projection.subject, items: reads > renderedAfterReads ? [{ expanded }] : [] };
      },
      async isVisible() {
        return true;
      },
      async click(locator) {
        clicks.push(locator);
      },
      async fill() {},
      async select() {},
      async close() {},
    };
    return { client, clicks: () => clicks };
  }
  const page = () => UI.page({ route: '/order', scope: UI.by.css('main'), access: 'public', description: 'Order', elements: { notifications: UI.components.disclosure('Notifications') } });

  afterEach(() => forgetDrivers());

  it('clicks the trigger of a collapsed element to expand it', async () => {
    const spy = browserShowing(false);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').expand(page().notifications);

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'button', name: 'Notifications' }]);
  });

  it('waits for the trigger to render before reading its state', async () => {
    const spy = browserShowing(false, 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').expand(page().notifications);

    expect(spy.clicks()).toHaveLength(1);
  });

  it('leaves an already expanded element alone', async () => {
    const spy = browserShowing(true);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').expand(page().notifications);

    expect(spy.clicks()).toEqual([]);
  });

  it('collapses an expanded element', async () => {
    const spy = browserShowing(true);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').collapse(page().notifications);

    expect(spy.clicks()).toHaveLength(1);
  });
});

describe('Actor — choosing a tab', () => {
  function barShowing(names: readonly string[], renderedAfterReads = 0, rows: readonly object[] = names.map((label) => ({ label, selected: false }))) {
    const clicks: Adapters.SerializedLocator[] = [];
    let reads = 0;
    const client: Adapters.BrowserClient = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readLocalStorage() {
        return {};
      },
      async snapshot(projection) {
        reads += 1;
        return { subject: projection.subject, items: reads > renderedAfterReads ? [...rows] : [] };
      },
      async isVisible() {
        return true;
      },
      async click(locator) {
        clicks.push(locator);
      },
      async fill() {},
      async select() {},
      async close() {},
    };
    return { client, clicks: () => clicks };
  }
  const layout = () => UI.layout({ description: 'Chrome', scope: UI.by.css('header'), elements: { tabs: UI.components.tabs(UI.by.css('header nav'), { tab: 'link' }) } });

  afterEach(() => forgetDrivers());

  it('clicks the tab as soon as the bar shows it', async () => {
    const spy = barShowing(['Tâches', 'Compte'], 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await screenActor('front').choose(layout().tabs, 'Compte');

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'link', name: 'Compte', within: { kind: 'css', value: 'header nav' } }]);
  });

  it('says the tabs are read without a label, where their own reading gives none', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    try {
      const spy = barShowing([], 0, [{ name: 'Compte' }]);
      useDrivers({ browser: Drivers.browser(spy.client) });

      const choosing = screenActor('front').choose(layout().tabs, 'Compte');
      const failure = expect(choosing).rejects.toThrow('the tabs are read without a label');
      await vi.runAllTimersAsync();
      await failure;
    } finally {
      vi.useRealTimers();
    }
  });

  it('says which tabs the bar shows when the requested one is missing, without clicking', async () => {

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    try {
      const spy = barShowing(['Tâches', 'Compte']);
      useDrivers({ browser: Drivers.browser(spy.client) });

      const choosing = screenActor('front').choose(layout().tabs, 'Comptes');
      const failure = expect(choosing).rejects.toThrow(/no tab of that name in the tab bar — it shows "Tâches", "Compte"/);
      await vi.runAllTimersAsync();
      await failure;
      expect(spy.clicks()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('an actor class whose member is named like a gesture', () => {
  it('is refused for a method, inherited from a class of the project included', () => {
    class Opener extends FrontHumanActor {
      override async open(): Promise<void> {}
    }
    class Manager extends Opener {}

    expect(() => new ActorTypeRegistry().define('manager', Manager)).toThrow('Actor "manager" (Manager) declares open, the name of a screen gesture. Rename it.');
  });

  it('is refused for a field', () => {
    const Holding = class Holder extends Actor {
      constructor(name: string, type: string) {
        super(name, type);
        Object.assign(this, { check: 'the first one' });
      }
    };

    expect(() => new ActorTypeRegistry().define('holder', Holding)).toThrow('declares check, the name of a screen gesture');
  });

  it.each(['performs', 'resultOf'])('is refused for %s, which the steps give', (member) => {
    class Clerk extends Actor {}
    Object.defineProperty(Clerk.prototype, member, { value: () => undefined });

    expect(() => new ActorTypeRegistry().define('clerk', Clerk)).toThrow(`Actor "clerk" (Clerk) declares ${member}, which the library gives an actor in its steps. Rename it.`);
  });

  it('is named too when its constructor fails as its members are read', () => {
    class Broken extends Actor {
      constructor(name: string, type: string) {
        super(name, type);
        throw new Error('no directory');
      }
    }

    expect(() => new ActorTypeRegistry().define('clerk', Broken)).toThrow('Actor "clerk" (Broken) could not be built to check its members: no directory');
  });
});
