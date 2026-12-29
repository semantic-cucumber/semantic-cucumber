import { afterEach, describe, expect, it } from 'vitest';
import { Operation, Systems, cacheKeys, pushMessage, table, topic } from '@semantic-cucumber/system';
import { useMountPoints } from '@semantic-cucumber/system/internal';
import { SystemRegistry } from '../../../src/runtime/systems/systems';
import { END_VIEW_SCENARIO, VIEW_REFUSAL, WATCH_VIEW } from '@semantic-cucumber/system/internal';

describe('the systems the project declares', () => {
  it('resets those that can, in declaration order', async () => {
    const done: string[] = [];
    const registry = new SystemRegistry();
    registry.define('shippingDb', { reset: () => void done.push('shippingDb') });
    registry.define('orderDb', { reset: async () => void done.push('orderDb') });

    await registry.resetAll();

    expect(done).toEqual(['shippingDb', 'orderDb']);
  });

  // Declaring must not force an empty method: a system without reset stays known, so it counts among the unobserved.
  it('accepts a system that has nothing to forget', async () => {
    const registry = new SystemRegistry();
    registry.define('customerOrders', {});

    await expect(registry.resetAll()).resolves.toBeUndefined();
    expect(registry.names()).toEqual(['customerOrders']);
  });

  it('awaits each reset before the next one', async () => {
    const order: string[] = [];
    const registry = new SystemRegistry();
    registry.define('lente', {
      reset: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push('lente');
      },
    });
    registry.define('rapide', { reset: () => void order.push('rapide') });

    await registry.resetAll();

    expect(order).toEqual(['lente', 'rapide']);
  });
});

describe('subscribing to the declared message buses', () => {
  const bus = (calls: string[]) => ({
    name: 'kafka:shipment',
    family: 'bus' as const,
    [WATCH_VIEW]: async () => void calls.push('watch'),
  });

  it('calls the watch of a registered bus, and awaits it', async () => {
    const calls: string[] = [];
    const registry = new SystemRegistry();
    registry.define('shippingEvents', bus(calls) as never);

    await registry.watchAll();

    expect(calls).toEqual(['watch']);
  });

  it('does nothing when no bus is registered', async () => {
    const registry = new SystemRegistry();
    registry.define('shippingDb', { reset: () => undefined });

    await expect(registry.watchAll()).resolves.toBeUndefined();
  });

  // The family and the `watch` tell a bus apart, never the class.
  it('subscribes only the buses, leaving the other systems aside', async () => {
    const calls: string[] = [];
    const registry = new SystemRegistry();
    registry.define('shippingDb', { reset: () => undefined } as never);
    registry.define('shippingEvents', bus(calls) as never);

    await registry.watchAll();

    expect(calls).toEqual(['watch']);
  });

  // 139: a push connection lasts a scenario; what has no scenario's end, a bus, keeps its subscription.
  it('ends the scenario of the systems of a family that have one, leaving the others open', async () => {
    const calls: string[] = [];
    const registry = new SystemRegistry();
    registry.define('liveOrders', { name: 'ws:live', family: 'push', [WATCH_VIEW]: async () => undefined, [END_VIEW_SCENARIO]: async () => void calls.push('push') } as never);
    registry.define('shippingEvents', bus(calls) as never);

    await registry.endScenarioAll((family) => family === 'push');

    expect(calls).toEqual(['push']);
  });

  // `watch` is recognized by capability, not by a literal family: a push connection must open before the
  // scenarios like a bus, or it would miss what the When pushes.
  it('also opens a push connection, recognized by its watch', async () => {
    const calls: string[] = [];
    const registry = new SystemRegistry();
    registry.define('liveOrders', {
      name: 'ws:live',
      family: 'push' as const,
      [WATCH_VIEW]: async () => void calls.push('watch'),
    } as never);

    await registry.watchAll();

    expect(calls).toEqual(['watch']);
  });

  // A refused connection no longer fails the scenario: the end of the run says why it went unobserved.
  it('gives why the connection of a family was refused, and nothing when it opened', () => {
    const registry = new SystemRegistry();
    registry.define('shippingEvents', bus([]) as never);
    registry.define('liveOrders', { name: 'ws:live', family: 'push' as const, [WATCH_VIEW]: async () => undefined, [VIEW_REFUSAL]: () => 'refused (401).' } as never);

    expect(registry.refusalsOf((family) => family === 'push')).toEqual([{ system: 'ws:live', cause: 'refused (401).' }]);
    expect(registry.refusalsOf((family) => family !== 'push')).toEqual([]);
  });

  // A push client connects to the application, so it waits for the suite's own BeforeAll.
  it('opens only the requested families', async () => {
    const calls: string[] = [];
    const registry = new SystemRegistry();
    registry.define('shippingEvents', { ...bus([]), [WATCH_VIEW]: async () => void calls.push('event') } as never);
    registry.define('liveOrders', { name: 'ws:live', family: 'push' as const, [WATCH_VIEW]: async () => void calls.push('push') } as never);

    await registry.watchAll((family) => family !== 'push');
    await registry.watchAll((family) => family === 'push');

    expect(calls).toEqual(['event', 'push']);
  });
});

describe('the journals the declared systems hold', () => {
  const journal = (name: string) => ({
    name,
    form: 'journal' as const,
    mark: async () => 0,
    since: async () => [],
  });

  const state = (name: string) => ({
    name,
    form: 'state' as const,
    mark: async () => [],
    since: async () => ({ created: [], updated: [], removed: [] }),
  });

  it('finds the system that is itself a journal', () => {
    const registry = new SystemRegistry();
    registry.define('socket', journal('socket:customer') as never);

    expect(registry.journals().map((j) => j.name)).toEqual(['socket:customer']);
  });

  it('finds the journals a view exposes', () => {
    const registry = new SystemRegistry();
    registry.define('événements', {
      shipments: journal('kafka:shipment'),
      notifications: journal('kafka:orderNotification'),
    } as never);

    expect(registry.journals().map((j) => j.name).sort()).toEqual([
      'kafka:orderNotification',
      'kafka:shipment',
    ]);
  });

  // The composite an external API keeps inside is not a second journal of the same name.
  it('finds an external API once, not again through the composite it keeps inside', () => {
    const addAddress = Operation.command({ description: 'Grant an access', match: { method: 'POST', path: '/accesses' } });
    const registry = new SystemRegistry();
    registry.define('mailer', Systems.ExternalApi.create({ name: 'mailer', operations: { addAddress } }) as never);

    expect(registry.journals().map((journal) => journal.name)).toEqual(['mailer', 'mailer:addAddress']);
  });

  // What a declared channel carries is watched without a phrase naming it, or nothing unasserted shows.
  it('finds the subjects of a push view and the topics of a bus view, grouped under the view', () => {
    const registry = new SystemRegistry();
    registry.define('live', Systems.PushChannel.create({ name: 'live', messages: { mute: pushMessage<{ orderId: string }>('mute') } }) as never);
    registry.define('events', Systems.MessageBus.create({ name: 'events', topics: { shipped: topic<{ id: string }>('order-shipped') } }) as never);

    expect(registry.journals().map((journal) => journal.name).sort()).toEqual(['bus:order-shipped', 'live:mute']);
  });

  it('leaves the states aside', () => {
    const registry = new SystemRegistry();
    registry.define('base', { created: state('mysql:notification') } as never);

    expect(registry.journals()).toEqual([]);
  });

  // A view may have accessors that build something: calling them on the way would be an unrequested side effect.
  it('does not call the accessors of a view', () => {
    let called = false;
    const registry = new SystemRegistry();
    registry.define('vue', {
      get trap() {
        called = true;
        return journal('kafka:piège');
      },
    } as never);

    expect(registry.journals()).toEqual([]);
    expect(called).toBe(false);
  });
});

describe('the states the declared systems hold', () => {
  const state = (name: string) => ({
    name,
    form: 'state' as const,
    mark: async () => [],
    since: async () => ({ byLeaf: {} }),
    leaves: [],
  });

  it('finds the tables a view keeps in a group, and those it holds itself', () => {
    const registry = new SystemRegistry();
    registry.define('orderDb', { tables: { order: state('db:orders.order'), lines: state('db:orders.lines') } } as never);
    registry.define('cache', { carts: state('cache:shop.carts') } as never);

    expect(registry.watchedStates().map((s) => s.name)).toEqual([
      'db:orders.order',
      'db:orders.lines',
      'cache:shop.carts',
    ]);
  });

  it('recognizes the tables and keys of the views the library declares, without resolving their driver', () => {
    class OrdersDb extends Systems.SqlDatabase.with({ name: 'db:orders', tables: { orders: table('orders', { key: 'id' }) } }) {}
    class ShopCache extends Systems.Cache.with({ name: 'cache:shop', keys: { carts: cacheKeys('cart:*') } }) {}
    const registry = new SystemRegistry();
    registry.define('ordersDb', OrdersDb.create() as never);
    registry.define('shopCache', ShopCache.create() as never);

    expect(registry.watchedStates().map((s) => s.name)).toEqual(['db:orders.orders', 'cache:shop.carts']);
  });

  // A facet (`.created`) has no leaves: watching it would double its table's fingerprint.
  it('does not take a facet for a state', () => {
    const facet = { name: 'db:orders.orders.created', form: 'state', mark: async () => [], since: async () => [] };
    const registry = new SystemRegistry();
    registry.define('ordersDb', { tables: { created: facet } } as never);

    expect(registry.watchedStates()).toEqual([]);
  });

  it('finds apart the keys of a browser storage, watched by their fingerprint, and leaves aside what a page shows', () => {
    const cart = { name: 'storage:shop.cart', form: 'state', keptByTheBrowser: true, read: async () => undefined, mark: async () => 'absent', since: async () => undefined, fingerprint: async () => 'absent' };
    const shown = { name: 'page:cart.lines', form: 'state', readsPresent: true, mark: async () => null, since: async () => [] };
    const registry = new SystemRegistry();
    registry.define('shop', { keys: { cart }, lines: shown } as never);

    expect(registry.watchedStates()).toEqual([]);
    expect(registry.watchedPresentStates().map((s) => s.name)).toEqual(['storage:shop.cart']);
  });

  it('leaves the journals aside', () => {
    const registry = new SystemRegistry();
    registry.define('événements', { shipments: { name: 'bus:shipment', form: 'journal', mark: async () => 0, since: async () => [] } } as never);

    expect(registry.watchedStates()).toEqual([]);
  });

  // A state resolves its driver on first read: calling it at declaration would throw before the drivers are injected.
  it('calls the accessors of neither a view nor its groups', () => {
    let called = false;
    const registry = new SystemRegistry();
    registry.define('vue', {
      tables: {
        get trap() {
          called = true;
          return state('db:piège');
        },
      },
    } as never);

    expect(registry.watchedStates()).toEqual([]);
    expect(called).toBe(false);
  });
});

describe('what a view says the run does with it', () => {
  const state = (name: string) => ({ name, form: 'state', mark: async () => [], since: async () => [], leaves: [] }) as never;

  it('does not reset a view declared with resetEachScenario: false', async () => {
    const done: string[] = [];
    const registry = new SystemRegistry();
    registry.define('db:catalog', { reset: () => void done.push('db:catalog') }, { resetEachScenario: false });
    registry.define('db:orders', { reset: () => void done.push('db:orders') });

    await registry.resetAll();

    expect(done).toEqual(['db:orders']);
  });

  it('does not watch the states of a view declared with watchUnassertedWrites: false', () => {
    const registry = new SystemRegistry();
    registry.define('db:audit', { tables: { audit: state('db:audit.audit') } } as never, { watchUnassertedWrites: false });
    registry.define('db:orders', { tables: { orders: state('db:orders.orders') } } as never);

    expect(registry.watchedStates().map((state) => (state as { name: string }).name)).toEqual(['db:orders.orders']);
  });

  it('keeps them among the declared states, after the watched ones', () => {
    const registry = new SystemRegistry();
    registry.define('db:audit', { tables: { audit: state('db:audit.audit') } } as never, { watchUnassertedWrites: false });
    registry.define('db:orders', { tables: { orders: state('db:orders.orders') } } as never);

    expect(registry.declaredStates().map((state) => (state as { name: string }).name)).toEqual(['db:orders.orders', 'db:audit.audit']);
  });

  // The views follow the order of their imports: a parent emptied before its child breaks the foreign key.
  it('tries a failed reset again after the others, until it succeeds', async () => {
    const rows = new Set(['order', 'line']);
    const registry = new SystemRegistry();
    registry.define('db:orders', {
      reset: () => {
        if (rows.has('line')) throw new Error('a foreign key constraint fails');
        rows.delete('order');
      },
    });
    registry.define('db:lines', { reset: () => void rows.delete('line') });

    await registry.resetAll();

    expect([...rows]).toEqual([]);
  });

  it('gives up once a pass resets nothing more, with the first error of the view that still fails', async () => {
    const registry = new SystemRegistry();
    registry.define('db:orders', {
      reset: () => {
        throw new Error('the database is unreachable');
      },
    });
    registry.define('db:lines', { reset: () => undefined });

    await expect(registry.resetAll()).rejects.toThrow(
      'The view "db:orders" could not be reset before the scenario, even after the other views were: the database is unreachable',
    );
  });

  it('adopts the views the library built, by their name and with their settings', async () => {
    const done: string[] = [];
    const registry = new SystemRegistry();
    const orders = { name: 'db:orders', reset: () => void done.push('db:orders') };
    const catalog = { name: 'db:catalog', reset: () => void done.push('db:catalog') };

    registry.adopt([
      { view: orders, resetEachScenario: true, watchUnassertedWrites: true },
      { view: catalog, resetEachScenario: false, watchUnassertedWrites: true },
    ]);
    await registry.resetAll();

    expect(registry.names()).toEqual(['db:orders', 'db:catalog']);
    expect(done).toEqual(['db:orders']);
  });

  it('refuses two views of one name, which the report would show as one', () => {
    const registry = new SystemRegistry();

    expect(() =>
      registry.adopt([
        { view: { name: 'db:orders' }, resetEachScenario: true, watchUnassertedWrites: true },
        { view: { name: 'db:orders' }, resetEachScenario: true, watchUnassertedWrites: true },
      ]),
    ).toThrow('Two views are named "db:orders": the report would show them as one. Build each view once, under a name of its own.');
  });

  it('leaves external APIs and mailboxes out of the systems no phrase measures', () => {
    const registry = new SystemRegistry();
    registry.define('customers', Systems.ExternalApi.create({ name: 'customers', operations: {} }) as never);
    registry.define('db:orders', { name: 'db:orders' } as never);

    expect([...registry.knownAs().keys()]).toEqual(['db:orders']);
  });
});

describe('what a declared system holds', () => {
  const orderShipped = { name: 'push:live.orderShipped' };
  const shipped = { name: 'bus:shipping' };

  it('holds the system itself and what its data properties hold, a view\'s topics and subjects included', () => {
    const registry = new SystemRegistry();
    registry.define('liveChannel', { orderShipped } as never);
    registry.define('shippingEvents', { topics: { shipping: shipped } } as never);

    expect(registry.holds(orderShipped)).toBe(true);
    expect(registry.holds(shipped)).toBe(true);
  });

  it('holds nothing of a system left out of the declaration', () => {
    const registry = new SystemRegistry();
    registry.define('shippingEvents', { topics: { shipping: shipped } } as never);

    expect(registry.holds(orderShipped)).toBe(false);
  });

  it('never calls an accessor to find out', () => {
    const registry = new SystemRegistry();
    let called = false;
    registry.define('view', Object.defineProperty({}, 'lazy', {
      get: () => {
        called = true;
        return orderShipped;
      },
    }));

    expect(registry.holds(orderShipped)).toBe(false);
    expect(called).toBe(false);
  });
});

describe('the routes of the declared external APIs', () => {
  it('gives the route of every operation an external API declares, its queries included', () => {
    const registry = new SystemRegistry();
    registry.define(
      'customers',
      Systems.ExternalApi.create({
        name: 'customers',
        operations: {
          grant: Operation.command({ description: 'Grant an access', match: { method: 'POST', path: '/orders/:orderId/access' } }),
          order: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' } }),
        },
      }) as never,
    );

    expect(registry.apiRoutes()).toEqual([
      { method: 'POST', path: '/orders/:orderId/access' },
      { method: 'GET', path: '/orders/:orderId' },
    ]);
  });

  it('gives each route under the backend that holds its URL, whether it reads, and whether its body tells it apart', () => {
    const registry = new SystemRegistry();
    const token = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });
    const search = Operation.query({ description: 'Search', match: { method: 'POST', path: '/graphql', body: { matches: [{ operationName: 'Search' }] } } });
    registry.define('catalog', Systems.ExternalApi.create({ backend: 'catalog', name: 'products', operations: { token, search } }) as never);
    registry.define('payments', Systems.ExternalApi.create({ name: 'payments', operations: { token } }) as never);

    expect(registry.declaredRoutes()).toEqual([
      { system: 'catalog:products', backend: 'catalog', operation: 'token', reads: true, method: 'POST', path: '/oauth/token', distinguishedByBody: false, address: '' },
      { system: 'catalog:products', backend: 'catalog', operation: 'search', reads: true, method: 'POST', path: '/graphql', distinguishedByBody: true, carries: expect.any(Function), address: '' },
      { system: 'payments', backend: 'payments', operation: 'token', reads: true, method: 'POST', path: '/oauth/token', distinguishedByBody: false, address: '' },
    ]);
  });

  // A prefix is given as soon as the API is declared, before its first operation: init writes both at once.
  it('gives the backend of each declared external API, operations or not', () => {
    const registry = new SystemRegistry();
    const token = Operation.query({ description: 'Get a token', match: { method: 'POST', path: '/oauth/token' } });
    registry.define('catalog', Systems.ExternalApi.create({ name: 'catalog', operations: {} }) as never);
    registry.define('payments', Systems.ExternalApi.create({ backend: 'payments', name: 'refunds', operations: { token } }) as never);
    registry.define('shippingDb', {});

    expect(registry.declaredBackends()).toEqual(['catalog', 'payments']);
  });

  describe('with a colon in what names the backend', () => {
    afterEach(() => useMountPoints({}));

    it('reads the mount point of an API without a backend under its whole name', () => {
      useMountPoints({ 'mail:outbox': '/mail' });
      const registry = new SystemRegistry();
      const send = Operation.command({ description: 'Send a mail', match: { method: 'POST', path: '/messages' } });
      registry.define('mailOutbox', Systems.ExternalApi.create({ name: 'mail:outbox', operations: { send } }) as never);

      expect(registry.declaredRoutes()).toEqual([
        { system: 'mail:outbox', backend: 'mail:outbox', operation: 'send', reads: false, method: 'POST', path: '/messages', distinguishedByBody: false, address: '/mail' },
      ]);
    });

    it('reads the mount point of an API under its whole backend', () => {
      useMountPoints({ 'mail:europe': '/mail-europe' });
      const registry = new SystemRegistry();
      const send = Operation.command({ description: 'Send a mail', match: { method: 'POST', path: '/messages' } });
      registry.define('mailOutbox', Systems.ExternalApi.create({ backend: 'mail:europe', name: 'outbox', operations: { send } }) as never);

      expect(registry.declaredRoutes()).toEqual([
        { system: 'mail:europe:outbox', backend: 'mail:europe', operation: 'send', reads: false, method: 'POST', path: '/messages', distinguishedByBody: false, address: '/mail-europe' },
      ]);
    });
  });

  it('gives each operation with the identity of its system and its own name, for what run --observe names', () => {
    const registry = new SystemRegistry();
    const grant = Operation.command({ description: 'Grant an access', match: { method: 'POST', path: '/orders/:orderId/access' } });
    const order = Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' } });
    registry.define('customers', Systems.ExternalApi.create({ backend: 'customers', name: 'users', operations: { grant, order } }) as never);

    expect(registry.apiOperations()).toEqual([
      { systemKey: 'customers:users', part: 'grant', route: { method: 'POST', path: '/orders/:orderId/access' }, reads: false, distinguishedByBody: false },
      { systemKey: 'customers:users', part: 'order', route: { method: 'GET', path: '/orders/:orderId' }, reads: true, distinguishedByBody: false },
    ]);
  });

  it('gives no route for a system that calls nothing', () => {
    const registry = new SystemRegistry();
    registry.define('orders', { tables: {} } as never);

    expect(registry.apiRoutes()).toEqual([]);
  });
});

describe('the topics the declared buses carry', () => {
  it('gives the journal of every topic a bus view declares, named as the report names it', () => {
    const registry = new SystemRegistry();
    registry.define('bus:orders', Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders'), refunds: topic('refunds') } }) as never);

    expect(registry.topicJournals().map((journal) => journal.name)).toEqual(['bus:orders', 'bus:refunds']);
  });
});

describe('the routes of a system kept in a class', () => {
  const createLabel = Operation.command({ description: 'Create a label', match: { method: 'POST', path: '/labels' } });

  it.each([undefined, null])('are read past a field of its own left %s', (empty) => {
    class CarrierApi extends Systems.ExternalApi.with({ backend: 'carrier', name: 'labels', operations: { createLabel } }) {
      trackingId: string | null | undefined = empty;
    }
    const registry = new SystemRegistry();
    registry.define('carrier', CarrierApi.create() as never);

    expect(registry.declaredRoutes().map((route) => route.operation)).toEqual(['createLabel']);
  });
});
