import { describe, expect, it } from 'vitest';
import { targetFamilies } from './target-families';

const sources = [
  `export const ordersDb = Systems.SqlDatabase.create({ name: 'db:orders', tables: { orders: table('orders', { key: 'id' }) } });`,
  `export const alerts = Systems.Cache.create({ name: 'cache:alerts', keys: { alerts: keys('alert:*') } });`,
  `export const orderEvents = Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders') } });`,
  `export const live = Systems.PushChannel.create({ name: 'push:live', messages: { shipped: message('orderShipped') } });`,
  `class Mailbox extends Systems.Mailbox.with({ name: 'mail:outbox', operations: { report: sendReport } }) {}
   export const mailbox = Mailbox.create();`,
  `export const payments = Systems.ExternalAPI.create({ name: 'payments', operations: { refundPayment } });`,
  `export const Layout = UI.layout({ description: 'Chrome', elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });
   export const CartPage = UI.page({ route: '/cart', description: 'Cart', elements: { lines: UI.components.table('Lines') } });`,
  `export const ordersPlaced = derived(ordersDb.tables.orders.created, 'orders placed', (rows) => rows);
   export const announced = derived(orderEvents.topics.orders, 'announced', (events) => events);`,
];

// The family a target is declared with, read from the declarations as the report reads them.
describe('targetFamilies', () => {
  const familyOf = targetFamilies(sources);

  it('reads what a database or a cache keeps as stored, its facets included', () => {
    expect(familyOf('ordersDb.tables.orders')).toBe('stored');
    expect(familyOf('ordersDb.tables.orders.updated')).toBe('stored');
    expect(familyOf('alerts.keys.alerts.removed')).toBe('stored');
  });

  it('reads a topic, a push message and a mailbox as messages', () => {
    expect(familyOf('orderEvents.topics.orders')).toBe('message');
    expect(familyOf('live.messages.shipped')).toBe('message');
    expect(familyOf('mailbox')).toBe('message');
    expect(familyOf('mailbox.report')).toBe('message');
  });

  it('reads an external API and its operations as calls', () => {
    expect(familyOf('payments')).toBe('call');
    expect(familyOf('payments.refundPayment')).toBe('call');
  });

  it('reads a page journal as what was shown, what a page shows now as a state', () => {
    expect(familyOf('Layout.toasts')).toBe('shown');
    expect(familyOf('Layout.toasts.shown')).toBe('state');
    expect(familyOf('CartPage.lines')).toBe('state');
    expect(familyOf('Browser.route')).toBe('state');
  });

  it('reads a derived slice as its source', () => {
    expect(familyOf('ordersPlaced')).toBe('stored');
    expect(familyOf('announced')).toBe('message');
  });

  it('knows nothing of a target it finds no declaration for', () => {
    expect(familyOf('outsideWorld')).toBeUndefined();
  });
});
