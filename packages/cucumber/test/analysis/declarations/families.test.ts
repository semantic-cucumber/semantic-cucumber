import { describe, expect, it } from 'vitest';
import { readSystemFamilies } from '../../../src/analysis/declarations/families';

describe('readSystemFamilies', () => {
  it('reads the family and the name of a system declared with Systems.Mailbox.with({ name, operations })', () => {
    const source = `
class Mailbox extends Systems.Mailbox.with({
  operations: { name: sendNameMail, report: sendReceiptMail },
  name: 'mail:outbox',
}) {
  fails() {}
}
export const mailbox = Mailbox.create();
`;
    expect(readSystemFamilies(source)).toEqual([
      { variable: 'mailbox', system: 'mail:outbox', family: 'mail', label: 'Mail', icon: '✉️', outbound: true },
    ]);
  });

  it('names a system declared with a backend by its key, backend:name, as its measures name it', () => {
    const declaredClass = `class Mailbox extends Systems.Mailbox.with({ backend: 'messaging', name: 'mail', operations: { report: sendReceiptMail } }) {}
export const mailbox = Mailbox.create();`;
    const createdView = `export const keys = Systems.Cache.create({ name: 'sessions', backend: 'redis', keys: { session: 'session:*' } });`;

    expect(readSystemFamilies(declaredClass)[0]).toMatchObject({ variable: 'mailbox', system: 'messaging:mail' });
    expect(readSystemFamilies(createdView)[0]).toMatchObject({ variable: 'keys', system: 'redis:sessions' });
  });

  it('reads a SQL view declared with Systems.SqlDatabase.with({ name, tables })', () => {
    const source = `class ShippingDb extends Systems.SqlDatabase.with({
  name: 'db:shipping',
  tables: { shipment: table<ShipmentRow>('shipment', { key: 'id' }) },
}) {
  reset() { return this.driver.deleteAll('shipment'); }
}
export const shippingDb = new ShippingDb();`;
    expect(readSystemFamilies(source)[0]).toMatchObject({
      variable: 'shippingDb',
      system: 'db:shipping',
      family: 'database',
      outbound: false,
    });
  });

  // A check of the whole table covers its slices, so the analysis must know which table a slice cuts.
  it('reads which declared table each slice of a view cuts, a slice being a table or a collection with a where', () => {
    const source = `class ShipmentsDb extends Systems.SqlDatabase.with({
  name: 'db:shipments',
  tables: {
    shipments: table<ShipmentRow>('shipments', { key: 'id' }),
    awaitingLabel: table<ShipmentRow>('shipments', { key: 'id', where: { tracking_number: null } }),
    delivered: table<ShipmentRow>(
      'shipments',
      { where: { status: 'DELIVERED' } },
    ),
    lateRefunds: table<RefundRow>('refunds', { where: { late: true } }),
  },
}) {}
export const shipmentsDb = new ShipmentsDb();`;

    expect(readSystemFamilies(source)[0]?.slices).toEqual({ awaitingLabel: 'shipments', delivered: 'shipments' });
  });

  // 138: the run names each journal of a bus view after its topic, `bus:<topic>`, whatever the view's own name.
  it('reads the topics of a bus view, created or declared with a class', () => {
    const created = `export const published = Systems.MessageBus.create({
  name: 'bus:order-events',
  topics: { orders: topic<OrderEvent>('orders'), shipping: topic<OrderEvent>("shipping", decode) },
});`;
    const declared = `class Readings extends Systems.MessageBus.with({ name: 'bus:readings', topics: { readings: topic('readings', avro) } }) {}
export const readings = new Readings();`;

    expect(readSystemFamilies(created)[0]?.topics).toEqual(['orders', 'shipping']);
    expect(readSystemFamilies(declared)[0]?.topics).toEqual(['readings']);
  });

  it('follows a topic written by a constant to its value, and reads none it cannot follow', () => {
    const file = '/project/semantics/systems/shipping-events.ts';
    const source = `const SHIPPING_TOPIC = 'shipping';
export const shippingEvents = Systems.MessageBus.create({ name: 'bus:shipping', topics: { shipping: topic<ParcelEvent>(SHIPPING_TOPIC), other: topic(topicFor('x')) } });`;
    const sources = { read: () => source, isFile: (candidate: string) => candidate === file, list: () => [] };

    expect(readSystemFamilies(source, { file, sources })[0]?.topics).toEqual(['shipping']);
  });

  it('reads no slice in a view whose tables are all whole', () => {
    const source = `const products = Systems.DocumentDatabase.create({ name: 'db:products', collections: { products: collection('products') } });`;

    expect(readSystemFamilies(source)[0]?.slices).toBeUndefined();
  });

  // Without its catalogue entry a document database fell back to external API.
  it('reads a document view declared with Systems.DocumentDatabase.with({ name, collections })', () => {
    const source = `class StockCache extends Systems.DocumentDatabase.with({ name: 'db:products', collections: { product: collection('products') } }) {}\nexport const stockCache = new StockCache();`;
    expect(readSystemFamilies(source)[0]).toMatchObject({
      variable: 'stockCache',
      system: 'db:products',
      family: 'database',
      outbound: false,
    });
  });

  it('reads a browser storage as the state a front keeps, not as an interface nor a third party', () => {
    const declaredClass = `class ShopStorage extends Systems.BrowserStorage.with({
  name: 'storage:shop',
  area: 'local',
  keys: { cart: key<CartLine[]>('cart') },
}) {}
export const shopStorage = new ShopStorage();`;
    const createdView = `export const preferences = BrowserStorageSystem.create({ name: 'storage:preferences', area: 'local', keys: {} });`;

    expect(readSystemFamilies(declaredClass)[0]).toEqual({
      variable: 'shopStorage',
      system: 'storage:shop',
      family: 'storage',
      label: 'Browser storage',
      icon: '💾',
      outbound: false,
    });
    expect(readSystemFamilies(createdView)[0]).toMatchObject({ variable: 'preferences', system: 'storage:preferences', family: 'storage' });
  });

  it('reads an IndexedDB database of the browser as a browser storage too', () => {
    const source = `export const benchDatabase = Systems.BrowserDatabase.create({ name: 'storage:bench-db', database: 'bench', stores: { notes: store<Note>('notes', { keyPath: 'id' }) } });
class Drafts extends BrowserDatabaseSystem.with({ name: 'storage:drafts', database: 'drafts', stores: {} }) {}
export const drafts = new Drafts();`;

    expect(readSystemFamilies(source).map(({ variable, system, family }) => ({ variable, system, family }))).toEqual([
      { variable: 'benchDatabase', system: 'storage:bench-db', family: 'storage' },
      { variable: 'drafts', system: 'storage:drafts', family: 'storage' },
    ]);
  });

  it('reads a view without behaviour, created straight from its family', () => {
    const source = `export const products = Systems.DocumentDatabase.create({
  name: 'db:products',
  database: 'cache',
  collections: { product: collection<ProductDoc>('products', { key: 'sku' }) },
});
export const shopCache = Systems.Cache.create({ name: 'cache:shop', keys: { carts: keys('cart:*') } });`;
    expect(readSystemFamilies(source)).toEqual([
      { variable: 'products', system: 'db:products', family: 'database', label: 'Database', icon: '🗄️', outbound: false },
      { variable: 'shopCache', system: 'cache:shop', family: 'cache', label: 'Cache', icon: '🔑', outbound: false },
    ]);
  });

  it('reads a mailbox created straight from its family as the mail it sends', () => {
    const source = `export const outbox = Systems.Mailbox.create({ name: 'mail:outbox', operations: { orderConfirmed } });`;
    expect(readSystemFamilies(source)).toEqual([expect.objectContaining({ variable: 'outbox', system: 'mail:outbox', family: 'mail' })]);
  });

  it('reads a bus view declared with Systems.MessageBus.with({ name, topics })', () => {
    const source = `class Events extends Systems.MessageBus.with({ name: 'bus:shipping', topics: { shipment: topic('shipment') } }) {}\nexport const events = new Events();`;
    expect(readSystemFamilies(source)[0]).toMatchObject({ variable: 'events', system: 'bus:shipping', family: 'event', icon: '📨', outbound: true });
  });

  // A push connection targets one client, unlike the bus's anonymous emission.
  it('reads a push view declared with Systems.PushChannel.with({ name, messages }), as an outbound family of its own', () => {
    const source = `class LiveChannel extends Systems.PushChannel.with({
  name: 'push:live',
  messages: { orderShipped: message('orderShipped', (pushed) => pushed.payload as ShippedNews) },
}) {}
export const liveChannel = new LiveChannel();`;
    expect(readSystemFamilies(source)).toEqual([
      {
        variable: 'liveChannel',
        system: 'push:live',
        family: 'push',
        label: 'Real-time push',
        icon: '📡',
        outbound: true,
        messages: { orderShipped: 'orderShipped' },
      },
    ]);
  });

  // The run names each journal of a push view after the subject its message is pushed under, not after its key.
  it('reads the subject of each message of a push view, following a constant and skipping a name it cannot follow', () => {
    const file = '/project/semantics/systems/live-channel.ts';
    const source = `const SHIPPED = 'order-shipped';
export const liveChannel = Systems.PushChannel.create({
  name: 'push:live',
  messages: { shipped: message<ShippedNews>(SHIPPED), cancelled: message('order-cancelled', decode), other: message(subjectFor('x')) },
});`;
    const sources = { read: () => source, isFile: (candidate: string) => candidate === file, list: () => [] };

    expect(readSystemFamilies(source, { file, sources })[0]?.messages).toEqual({ shipped: 'order-shipped', cancelled: 'order-cancelled' });
  });

  it('reads a push view without behaviour, created with Systems.PushChannel.create', () => {
    const source = `export const live = Systems.PushChannel.create({ name: 'push:live', messages: { stockLevels: message('stockLevelsUpdated') } });`;
    expect(readSystemFamilies(source)[0]).toMatchObject({ variable: 'live', system: 'push:live', family: 'push' });
  });

  // The DOM is a front's own output, not a third party's: outbound false, like a database.
  it('reads the browser declared with Systems.Browser.with({ name }), as its own output', () => {
    const source = `class AppUi extends Systems.Browser.with({ name: 'ui' }) {}\nexport const ui = new AppUi();`;
    expect(readSystemFamilies(source)[0]).toMatchObject({ variable: 'ui', system: 'ui', family: 'ui', icon: '🖥️', outbound: false });
  });

  // The field form no longer compiles, so a name written as a field is no declaration.
  it('reads no system from a class that extends its family directly, with a name field', () => {
    const source = `class LiveChannel extends Systems.PushChannel { readonly name = 'push:live'; }\nexport const liveChannel = new LiveChannel();`;
    expect(readSystemFamilies(source)).toEqual([]);
  });

  // The name the family had before.
  it('reads no push view from Systems.WebSocket, which is no family any more', () => {
    const source = `export const live = Systems.WebSocket.create({ name: 'push:live', messages: {} });`;
    expect(readSystemFamilies(source)).toEqual([]);
  });

  it('ignores a class whose base is not a known family', () => {
    const source = `class Widget extends SomethingElse {}\nexport const widget = new Widget();`;
    expect(readSystemFamilies(source)).toEqual([]);
  });
});
