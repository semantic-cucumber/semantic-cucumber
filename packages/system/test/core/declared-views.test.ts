import { afterEach, describe, expect, it } from 'vitest';
import { Systems, pushMessage, table, topic } from '../../src/index';
import { closeDeclaredViews, declaredViews, forgetDeclaredViews, viewsBuiltLate } from '../../src/core/declared-views';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { unwiredViews } from '../../src/drivers/unwired-views';

afterEach(() => {
  forgetDeclaredViews();
  forgetDrivers();
});

describe('a view registers itself where it is built', () => {
  it('says a bus view is one of the bus family', () => {
    expect(Systems.MessageBus.create({ name: 'bus:kinds', topics: {} }).family).toBe('bus');
  });

  it('is known to the run without any list, in the order the views are built', () => {
    const orders = Systems.SqlDatabase.create({ name: 'db:orders', tables: { orders: table('orders') } });
    const events = Systems.MessageBus.create({ name: 'bus:orders', topics: {} });

    expect(declaredViews().map((declared) => declared.view)).toEqual([orders, events]);
  });

  it('is reset each scenario and watched for unasserted writes unless it says otherwise', () => {
    Systems.SqlDatabase.create({ name: 'db:orders', tables: {} });
    Systems.SqlDatabase.create({ name: 'db:catalog', tables: {}, resetEachScenario: false, watchUnassertedWrites: false });

    expect(declaredViews().map(({ resetEachScenario, watchUnassertedWrites }) => ({ resetEachScenario, watchUnassertedWrites }))).toEqual([
      { resetEachScenario: true, watchUnassertedWrites: true },
      { resetEachScenario: false, watchUnassertedWrites: false },
    ]);
  });

  it('registers an external API and a mailbox too', () => {
    const partner = Systems.ExternalApi.create({ name: 'partner', operations: {} });

    expect(declaredViews().map((declared) => declared.view)).toEqual([partner]);
  });

  // It would promise what it does not do.
  it('refuses a view that asks to be reset and has no reset()', () => {
    expect(() => Systems.Cache.create({ name: 'cache:rates', keys: {}, resetEachScenario: true })).toThrow(
      '"cache:rates" asks to be reset before every scenario, but has no reset(): write one, or remove resetEachScenario.',
    );
  });

  it('sets aside a view built once the run started, which the run can neither reset nor subscribe', () => {
    Systems.SqlDatabase.create({ name: 'db:orders', tables: {} });
    closeDeclaredViews();
    const late = Systems.SqlDatabase.create({ name: 'db:late', tables: {} });

    expect(declaredViews()).toHaveLength(1);
    expect(viewsBuiltLate()).toEqual([late]);
  });
});

describe('a view that listens before the first scenario, without its driver', () => {
  it('is named with the line of the infra that wires it: a bus that subscribes, a push channel', () => {
    const events = Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders') } });
    const audit = Systems.MessageBus.create({ name: 'bus:audit', bus: 'audit', topics: { audit: topic('audit') } });
    const live = Systems.PushChannel.create({ name: 'push:live', messages: { shipped: pushMessage('orderShipped') } });

    expect(unwiredViews([events, audit, live])).toEqual([
      '"bus:orders" listens to a bus the infra does not declare: declare it with back().withBus({ url }), or remove the view\'s import.',
      '"bus:audit" listens to a bus the infra does not declare: declare it with back().withBus(\'audit\', { url }), or remove the view\'s import.',
      '"push:live" listens to a push channel the infra does not declare: declare it with back().withPush(transport, { url }) or front().withPush(\'websocket\', { url, messageFactories }), or remove the view\'s import.',
    ]);
  });

  it('is not named once its driver is wired, nor when it listens to nothing', () => {
    useDrivers({ push: Drivers.push({ open: async () => {}, close: async () => {} }) });
    const live = Systems.PushChannel.create({ name: 'push:live', messages: {} });
    const quiet = Systems.MessageBus.create({ name: 'bus:quiet', topics: {} });
    const orders = Systems.SqlDatabase.create({ name: 'db:orders', tables: {} });

    expect(unwiredViews([live, quiet, orders])).toEqual([]);
  });
});
