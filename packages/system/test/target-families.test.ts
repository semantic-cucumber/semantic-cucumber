import { afterEach, describe, expect, it } from 'vitest';
import { BrowserDriver } from '../src/browser/browser.driver';
import type { BrowserClient } from '../src/browser/browser-client';
import { together } from '../src/core/composite';
import { forgetDeclaredViews } from '../src/core/declared-views';
import { derived } from '../src/core/derived';
import { forgetDrivers } from '../src/drivers/driver-registry';
import { cacheKeys, pushMessage, Operation, Systems, table, topic } from '../src/index';
import { CacheSystem } from '../src/cache/cache';
import { MailboxSystem } from '../src/mail/mailbox';
import type { Row } from '../src/sql/clients/sql-client';

afterEach(() => {
  forgetDeclaredViews();
  forgetDrivers();
});

type OrderRow = Row & { id: number; status: string };

const placeOrder = Operation.command({ description: 'Place an order', match: { method: 'POST', path: '/orders' } });
const findOrder = Operation.query({ description: 'Find an order', match: { method: 'GET', path: '/orders/:orderId' } });
const sendReport = Operation.command({ description: 'Send a report mail', match: { method: 'POST', path: '/mail' } });

function ordersDb() {
  return Systems.SqlDatabase.create({
    name: 'db:orders',
    tables: { orders: table<OrderRow>('orders', { key: 'id' }), audit: table<OrderRow>('audit') },
  });
}

// What the verb of a check must match, set where the target is declared, never read from its technique.
describe('the semantic family a target carries', () => {
  it('is stored for a table, its facets and a key pattern', () => {
    const orders = ordersDb().tables.orders;
    const cache = CacheSystem.create({ name: 'cache:orders', keys: { orders: cacheKeys('order:*') } });

    expect(orders.semanticFamily).toBe('stored');
    expect(orders.created.semanticFamily).toBe('stored');
    expect(orders.updated.semanticFamily).toBe('stored');
    expect(cache.keys.orders.semanticFamily).toBe('stored');
    expect(cache.keys.orders.removed.semanticFamily).toBe('stored');
  });

  it('is a call for a command, a query and an external API as a whole', () => {
    const shop = Systems.ExternalApi.create({ name: 'shop', operations: { placeOrder, findOrder } });

    expect(shop.placeOrder.semanticFamily).toBe('call');
    expect(shop.findOrder.semanticFamily).toBe('call');
    expect(shop.semanticFamily).toBe('call');
  });

  // Technically a mail is an HTTP request to the mocked mailing API: its declaration says it is a message.
  it('is a message for an operation of a mailbox, and for the mailbox as a whole', () => {
    class Mailbox extends MailboxSystem.with({ name: 'mail:outbox', operations: { report: sendReport } }) {}
    const mailbox = Mailbox.create();

    expect(mailbox.report.semanticFamily).toBe('message');
    expect(mailbox.semanticFamily).toBe('message');
  });

  it('keeps a call for the same command declared in an external API next to a mailbox', () => {
    class Mailbox extends MailboxSystem.with({ name: 'mail:outbox', operations: { report: sendReport } }) {}
    const mailbox = Mailbox.create();
    const reporting = Systems.ExternalApi.create({ name: 'reporting', operations: { report: sendReport } });

    expect(mailbox.report.semanticFamily).toBe('message');
    expect(reporting.report.semanticFamily).toBe('call');
  });

  it('is a message for a topic and for a push message', () => {
    const events = Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders') } });
    const live = Systems.PushChannel.create({ name: 'push:live', messages: { shipped: pushMessage('orderShipped') } });

    expect(events.topics.orders.semanticFamily).toBe('message');
    expect(live.messages.shipped.semanticFamily).toBe('message');
  });

  it('is shown for what a page journal caught, a state for what a page shows now', () => {
    const driver = BrowserDriver.of({} as BrowserClient);

    expect(driver.journal('layout::toasts').semanticFamily).toBe('shown');
    expect(driver.state({ subject: 'checkout::summary', select: '.summary', selectKind: 'css', data: '', mode: 'state', capture: false }).semanticFamily).toBe(
      'state',
    );
  });

  it('is the family of its source for a derived slice', () => {
    const orders = ordersDb().tables.orders;
    const events = Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders') } });

    expect(derived(orders.created, 'placed', (rows) => rows).semanticFamily).toBe('stored');
    expect(derived(events.topics.orders, 'placed', (messages) => messages).semanticFamily).toBe('message');
  });

  it('is the family its parts share for a composite, and none when they differ', () => {
    const shop = Systems.ExternalApi.create({ name: 'shop', operations: { placeOrder } });
    const billing = Systems.ExternalApi.create({ name: 'billing', operations: { placeOrder } });
    class Mailbox extends MailboxSystem.with({ name: 'mail:outbox', operations: { report: sendReport } }) {}
    const mailbox = Mailbox.create();

    expect(together('partners', shop, billing).semanticFamily).toBe('call');
    expect(together('the outside world', shop, mailbox).semanticFamily).toBeUndefined();
  });
});
