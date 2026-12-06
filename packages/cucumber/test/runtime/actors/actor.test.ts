import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { BrowserClient } from '@semantic-cucumber/system';
import { Actor } from '../../../src/runtime/actors/actor';
import { ActorRegistry, ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { enteringActors } from '../../../src/runtime/actors/actor-parameter';
import { CurrentActors } from '../../../src/runtime/actors/current-actors';
import { UI } from '../../../src/runtime/front/pages';
import type { SerializedLocator } from '@semantic-cucumber/system';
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

    expect(unnamed.unnamed).toBe(true);
    expect(alice.unnamed).toBe(false);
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

  it('hands the current World registry to createActor', () => {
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

describe('hasRoles', () => {
  // The only thing an `ActorHasRoles` without a callback triggers.
  it('replaces the actor’s role list', () => {
    const alice = new Customer('Alice', 'customer');

    alice.hasRoles(['support', 'warehouse']);

    expect(alice.roles).toEqual(['support', 'warehouse']);
  });

  it('starts from an empty list by default', () => {
    expect(new Merchandiser('Bob', 'merchandiser').roles).toEqual([]);
  });

  // An actor whose role is held by an API sets it asynchronously: the lib awaits what `hasRoles` returns.
  it('honors an asynchronous override', async () => {
    class Async extends Actor {
      applied?: readonly string[];
      async hasRoles(roles: readonly string[]): Promise<void> {
        await Promise.resolve();
        this.applied = roles;
        this.roles = [...roles];
      }
    }
    const zoe = new Async('Zoe', 'customer');

    await zoe.hasRoles(['buyer']);

    expect(zoe.applied).toEqual(['buyer']);
    expect(zoe.roles).toEqual(['buyer']);
  });
});

describe('Actor — UI gestures', () => {
  function fakeBrowser(visibleOf: (locator: SerializedLocator) => number = () => 1) {
    const clicks: SerializedLocator[] = [];
    const fills: { locator: SerializedLocator; value: string }[] = [];
    const selects: { locator: SerializedLocator; option: string }[] = [];
    let current = 'http://localhost:4201/';
    const client: BrowserClient = {
      async open() {},
      async navigate(to) {
        current = to;
      },
      async currentUrl() {
        return current;
      },
      async readStorage() {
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

    await new Actor('front', 'front').navigate('/warehouse/wh-1');

    expect(spy.urlNow()).toBe('/warehouse/wh-1');
  });

  it('clicks a target, passing on its semantic locator', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const target = UI.by.role('button', { name: 'Configure' });

    await new Actor('front', 'front').click(target);

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'button', name: 'Configure' }]);
  });

  // Acting on the first of several would make the test depend on the order the page shows them in.
  it('refuses to click one of several elements its locator finds, and clicks none', async () => {
    const spy = fakeBrowser(() => 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(new Actor('front', 'front').click(UI.by.role('button', 'Remove'))).rejects.toThrow('The button "Remove" matches 2 elements on screen.');
    expect(spy.clicks()).toEqual([]);
  });

  it('refuses to drag onto one of several places its destination finds', async () => {
    const spy = fakeBrowser((locator) => (locator.kind === 'css' && locator.value === '.slot' ? 3 : 1));
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(new Actor('front', 'front').dragTo(UI.by.css('.photo'), UI.by.css('.slot'))).rejects.toThrow('The element css ".slot" matches 3 elements on screen.');
    expect(spy.clicks()).toEqual([]);
  });

  // Checking reads the box first and does nothing when it is checked already: read on the first of two, by chance.
  it('refuses to check one of two boxes its declaration finds, and clicks none', async () => {
    const spy = fakeBrowser(() => 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await expect(new Actor('front', 'front').check(UI.components.checkbox('Gift wrapping'))).rejects.toThrow('matches 2 elements on screen');
    expect(spy.clicks()).toEqual([]);
  });

  it('fills a value into a target designated by locator', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const field = UI.by.label('Nom');

    await new Actor('front', 'front').fill(field, 'Alice');

    expect(spy.fills()).toEqual([{ locator: { kind: 'label', value: 'Nom' }, value: 'Alice' }]);
  });

  it('picks an option in a target — the select verb', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const editor = UI.by.testId('gift-wrap-select');

    await new Actor('front', 'front').select(editor, 'RIBBON');

    expect(spy.selects()).toEqual([{ locator: { kind: 'testId', value: 'gift-wrap-select' }, option: 'RIBBON' }]);
  });

  // A sign the application is ready, which the next gesture's own target cannot give: shown before the application answers it.
  it('waits for a target to be shown, through the client, without acting on it', async () => {
    const awaited: SerializedLocator[] = [];
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, waitFor: async (locator) => void awaited.push(locator) }) });

    await new Actor('front', 'front').waitFor(UI.by.role('button', { name: 'Run' }));

    expect(awaited).toEqual([{ kind: 'role', role: 'button', name: 'Run' }]);
    expect(spy.clicks()).toEqual([]);
  });

  // A key press acts on the focused element: the target of the next press is given, not reached through the tab order.
  it('gives the focus to a target, through the client, without clicking it', async () => {
    const focused: SerializedLocator[] = [];
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser({ ...spy.client, focus: async (locator) => void focused.push(locator) }) });

    await new Actor('front', 'front').focus(UI.by.role('button', { name: 'Run' }));

    expect(focused).toEqual([{ kind: 'role', role: 'button', name: 'Run' }]);
    expect(spy.clicks()).toEqual([]);
  });

  it('tells the pace of its step each gesture it plays, by what it acts on', async () => {
    const spy = fakeBrowser();
    useDrivers({ browser: Drivers.browser(spy.client) });

    await new Actor('front', 'front').click(UI.by.role('button', { name: 'Pay' }));

    expect(gestureClock.last().gesture).toBe('click the button "Pay"');
  });

  // A clear error rather than silence; a back corpus without a browser simply never calls these gestures.
  it('throws when no browser driver is plugged', async () => {
    await expect(new Actor('front', 'front').navigate('/x')).rejects.toThrow(/No "browser" driver/);
  });
});

describe('Actor — expanding an element', () => {
  function browserShowing(expanded: boolean | null, renderedAfterReads = 0) {
    const clicks: SerializedLocator[] = [];
    let reads = 0;
    const client: BrowserClient = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readStorage() {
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

    await new Actor('front', 'front').expand(page().notifications);

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'button', name: 'Notifications' }]);
  });

  it('waits for the trigger to render before reading its state', async () => {
    const spy = browserShowing(false, 2);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await new Actor('front', 'front').expand(page().notifications);

    expect(spy.clicks()).toHaveLength(1);
  });

  it('leaves an already expanded element alone', async () => {
    const spy = browserShowing(true);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await new Actor('front', 'front').expand(page().notifications);

    expect(spy.clicks()).toEqual([]);
  });

  it('collapses an expanded element', async () => {
    const spy = browserShowing(true);
    useDrivers({ browser: Drivers.browser(spy.client) });

    await new Actor('front', 'front').collapse(page().notifications);

    expect(spy.clicks()).toHaveLength(1);
  });
});

describe('Actor — choosing a tab', () => {
  function barShowing(names: readonly string[], renderedAfterReads = 0) {
    const clicks: SerializedLocator[] = [];
    let reads = 0;
    const client: BrowserClient = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readStorage() {
        return {};
      },
      async snapshot(projection) {
        reads += 1;
        return { subject: projection.subject, items: reads > renderedAfterReads ? names.map((name) => ({ name, selected: false })) : [] };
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

    await new Actor('front', 'front').choose(layout().tabs, 'Compte');

    expect(spy.clicks()).toEqual([{ kind: 'role', role: 'link', name: 'Compte', within: { kind: 'css', value: 'header nav' } }]);
  });

  it('says which tabs the bar shows when the requested one is missing, without clicking', async () => {

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    try {
      const spy = barShowing(['Tâches', 'Compte']);
      useDrivers({ browser: Drivers.browser(spy.client) });

      const choosing = new Actor('front', 'front').choose(layout().tabs, 'Comptes');
      const failure = expect(choosing).rejects.toThrow(/no tab of that name in the tab bar — it shows "Tâches", "Compte"/);
      await vi.runAllTimersAsync();
      await failure;
      expect(spy.clicks()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
