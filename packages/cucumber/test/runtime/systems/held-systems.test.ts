import { describe, expect, it } from 'vitest';
import { Operation, Systems, collection, derived, pushMessage, table, together, topic } from '@semantic-cucumber/system';
import { heldSystemsOfSuite } from '../../../src/runtime/systems/held-systems';
import type { NotedTargets } from '../../../src/runtime/steps/noted-targets';

const orders = Systems.SqlDatabase.create({
  name: 'db:orders',
  tables: {
    lines: table<{ id: string; status: string }>('order_lines', { key: 'id' }),
    openLines: table<{ id: string; status: string }>('order_lines', { key: 'id', where: { status: 'open' } }),
  },
});
const catalog = Systems.DocumentDatabase.create({ name: 'db:catalog', collections: { products: collection<{ id: string }>('products', { key: 'id' }) } });
const orderEvents = Systems.MessageBus.create({ name: 'bus:orders', topics: { placed: topic('order-placed', (message) => message) } });
const stockPush = Systems.PushChannel.create({ name: 'push:client', messages: { restocked: pushMessage('stockRestocked', (body) => body) } });
const carrier = Systems.ExternalApi.create({
  name: 'carrier',
  backend: 'logistics',
  operations: { bookPickup: Operation.command({ description: 'Book a pickup', match: { method: 'POST', path: '/pickups' } }) },
});

const registered = [orders, catalog, orderEvents, stockPush, carrier].map((view) => ({ view, resetEachScenario: true, watchUnassertedWrites: true }));

function heldFor(target: unknown): unknown {
  const noted: NotedTargets = { phrase: 'the order is kept', operation: 'Fact', facets: [], checks: [{ verb: 'holdsIn', target }] };
  return heldSystemsOfSuite(registered, [noted])?.phrases[0]?.checks[0]?.targets;
}

describe('what a loaded step holds, named by the views the run built', () => {
  it('names a table by its view and its key, however the step reached it', () => {
    const rows = orders.tables.lines;

    expect(heldFor(rows)).toEqual([{ system: 'db:orders', slice: 'lines' }]);
  });

  it('keeps the facet of a table given one', () => {
    expect(heldFor(orders.tables['lines'].created)).toEqual([{ system: 'db:orders', slice: 'lines.created' }]);
  });

  it('names what a derived slice reads', () => {
    expect(heldFor(derived(catalog.collections.products, 'ids', (rows) => rows))).toEqual([{ system: 'db:catalog', slice: 'products' }]);
  });

  it('names each part of observables read together', () => {
    expect(heldFor(together('kept', orders.tables.lines, catalog.collections.products))).toEqual([
      { system: 'db:orders', slice: 'lines' },
      { system: 'db:catalog', slice: 'products' },
    ]);
  });

  it('names a topic and a pushed message by their view', () => {
    expect(heldFor(orderEvents.topics.placed)).toEqual([{ system: 'bus:orders' }]);
    expect(heldFor(stockPush.messages.restocked)).toEqual([{ system: 'push:client', subject: 'stockRestocked' }]);
  });

  it('names an operation taken out of its API by the API', () => {
    const { bookPickup } = carrier;

    expect(heldFor(bookPickup)).toEqual([{ system: 'logistics:carrier', operation: 'bookPickup' }]);
  });

  it('names a whole view alone', () => {
    expect(heldFor(carrier)).toEqual([{ system: 'logistics:carrier' }]);
  });

  it('attributes nothing to what no view holds', () => {
    expect(heldFor({ name: 'Browser.route' })).toEqual([]);
  });

  it('keeps the part of a page read together with a system', () => {
    const screen = { name: 'dom:/orders::toasts' };

    expect(heldFor({ name: 'kept', leaves: [screen, orders.tables.lines] })).toEqual([{ system: 'dom:/orders::toasts' }, { system: 'db:orders', slice: 'lines' }]);
  });

  it('says of each view its family, its parts and its operations', () => {
    expect(heldSystemsOfSuite(registered, [])?.views).toEqual([
      { system: 'db:orders', family: 'database', slices: { openLines: 'lines' } },
      { system: 'db:catalog', family: 'database' },
      { system: 'bus:orders', family: 'event', topics: ['order-placed'] },
      { system: 'push:client', family: 'push', messages: { restocked: 'stockRestocked' } },
      { system: 'logistics:carrier', backend: 'logistics', operations: { bookPickup: { description: 'Book a pickup', kind: 'command', route: { method: 'POST', path: '/pickups' } } } },
    ]);
  });

  it('reads of each view the parts its family declares, whatever else its class holds', () => {
    class Ledger extends Systems.SqlDatabase.with({ name: 'db:ledger', tables: { entries: table<{ id: string }>('entries', { key: 'id' }) } }) {
      readonly messages = { late: 'the order is late' };
      readonly topics = { placed: 'order-placed' };
    }
    class Alerts extends Systems.PushChannel.with({ name: 'push:alerts', messages: { raised: pushMessage('alertRaised', (body) => body) } }) {
      readonly tables = { late: null };
      readonly collections = 'none';
    }
    const views = [Ledger.create(), Alerts.create()].map((view) => ({ view, resetEachScenario: true, watchUnassertedWrites: true }));

    expect(heldSystemsOfSuite(views, [])?.views).toEqual([
      { system: 'db:ledger', family: 'database' },
      { system: 'push:alerts', family: 'push', messages: { raised: 'alertRaised' } },
    ]);
  });

  it('calls no accessor of a view', () => {
    const view = {
      name: 'db:lazy',
      family: 'database',
      get tables(): never {
        throw new Error('built in an accessor');
      },
    };

    expect(heldSystemsOfSuite([{ view, resetEachScenario: true, watchUnassertedWrites: true }], [])?.views).toEqual([{ system: 'db:lazy', family: 'database' }]);
  });

  it('keeps a view built once the run had started, once however often it was built', () => {
    const late = () => Systems.SqlDatabase.create({ name: 'db:late', tables: { rows: table<{ id: string }>('rows', { key: 'id' }) } });

    expect(heldSystemsOfSuite(registered, [], [late(), late()])?.views.filter((view) => view.system === 'db:late')).toEqual([{ system: 'db:late', family: 'database' }]);
  });

  it('keeps what the declared view says when a late one bears its name', () => {
    const late = Systems.SqlDatabase.create({ name: 'db:orders', tables: { rows: table<{ id: string }>('rows', { key: 'id' }) } });

    expect(heldSystemsOfSuite(registered, [], [late])?.views[0]).toEqual({ system: 'db:orders', family: 'database', slices: { openLines: 'lines' } });
  });

  it('gives a part two views hold to the one its name is of', () => {
    const shared = { name: 'db:orders.lines' };
    const views = ['db:order', 'db:orders'].map((name) => ({ view: { name, shared }, resetEachScenario: true, watchUnassertedWrites: true }));
    const noted: NotedTargets = { phrase: 'kept', operation: 'Fact', facets: [], checks: [{ verb: 'holdsIn', target: shared }] };

    expect(heldSystemsOfSuite(views, [noted])?.phrases[0]?.checks[0]?.targets).toEqual([{ system: 'db:orders', slice: 'lines' }]);
  });

  it('keeps the static reading of a part that bears no name', () => {
    const unnamed = {};
    const views = [{ view: { name: 'db:orders', unnamed }, resetEachScenario: true, watchUnassertedWrites: true }];
    const noted: NotedTargets = { phrase: 'kept', operation: 'Fact', facets: [], checks: [{ verb: 'holdsIn', target: unnamed }] };

    expect(heldSystemsOfSuite(views, [noted])?.phrases[0]?.checks[0]?.targets).toEqual([]);
  });

  it('says a check absent when its callback asserts an absence', () => {
    const noted: NotedTargets = {
      phrase: 'nothing is written',
      operation: 'Fact',
      facets: [],
      checks: [
        { verb: 'createdIn', target: orders.tables.lines, callback: (rows: { should: { beEmpty(): void } }) => rows.should.beEmpty() },
        { verb: 'createdIn', target: orders.tables.lines, callback: (rows: { should: { haveCount(count: number): void } }) => rows.should.haveCount(1) },
      ],
    };

    expect(heldSystemsOfSuite(registered, [noted])?.phrases[0]?.checks.map((check) => check.absent)).toEqual([true, undefined]);
  });

  it('says nothing of a run that built no view', () => {
    expect(heldSystemsOfSuite([], [], [])).toBeUndefined();
  });
});
