import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { Systems } from '../../../src/index';
import type { WiremockAdminClient } from '../../../src/http/wiremock-admin-client';
import { isApiOperation, Operation, Query, type Command } from '../../../src/http/operations/operation';
import { backendOf, createOperations, isOperationSystem, ExternalApiSystem } from '../../../src/http/operations/operation-composite';
import { pathParameters, pathPattern } from '../../../src/http/operations/paths';
import { WiremockDriver } from '../../../src/http/wiremock.driver';
import { MailboxSystem } from '../../../src/mail/mailbox';
import { forgetDrivers, useDrivers } from '../../../src/drivers/driver-registry';
import { forgetWindow, useWindow } from '../../../src/core/window';
import { countOf } from '../../../src/core/delta';
import { EXPECTED_RULE } from '../../../src/core/expected-rule';
import { oneOf } from '../one-of.fixture';
import { recordedRequest } from '../../../src/http/external-api.driver';
import { forgetStubbedQueries, outageStubs, stubbedCommands, stubbedQueries } from '../../../src/http/stubbed-queries';

afterEach(() => forgetWindow());

function fakeWiremock(received: { url: string; method: string; body?: unknown }[] = []) {
  const posted: { path: string; body: unknown }[] = [];
  const updated: { path: string; body: unknown }[] = [];
  const deleted: string[] = [];

  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      return { requests: received.map((request) => ({ request })) } as T;
    },
    async postJson<T>(path: string, body: unknown): Promise<T> {
      posted.push({ path, body });
      return { id: `id-${posted.length}` } as T;
    },
    async putJson<T>(path: string, body: unknown): Promise<T> {
      updated.push({ path, body });
      return undefined as T;
    },
    async deleteJson<T>(path: string): Promise<T> {
      deleted.push(path);
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };

  return { driver: WiremockDriver.of(client), posted, updated, deleted };
}

/** Declared in its domain file, bound by the view, like an action. */
const declaredReserveStock = Operation.command({
  description: 'Reserve the stock of an order',
  match: { method: 'POST', path: '/orders/:orderId/reservation' },
});

const reserveStock = (driver: WiremockDriver): Command =>
  createOperations({ name: 'inventory' }, driver, { reserveStock: declaredReserveStock }).reserveStock;

/** Two path parameters, to exercise the binding and the resource name. */
const linesOf = (driver: WiremockDriver) =>
  createOperations({ name: 'inventory' }, driver, {
    lines: Operation.command({
      description: 'Read the lines of an order',
      match: { method: 'GET', path: '/orders/:orderId/lines/:page' },
    }),
  }).lines;

const reservationsOf = (driver: WiremockDriver) =>
  createOperations({ name: 'inventory' }, driver, {
    reservations: Operation.command({
      description: 'Read the reservations of an order line',
      match: { method: 'GET', path: '/orders/:orderId/lines/:sku/reservations' },
    }),
  }).reservations;

/** A parameter declared outside the path: it lives in the query string. */
const searchOf = (driver: WiremockDriver) =>
  createOperations({ name: 'inventory' }, driver, {
    search: Operation.command({
      description: 'Search orders',
      match: { method: 'GET', path: '/orders' },
      query: ['status'],
    }),
  }).search;

/** The external API answers only the admin token. */
const adminOrderOf = (driver: WiremockDriver) =>
  createOperations({ name: 'inventory' }, driver, {
    adminOrder: Operation.command({
      description: 'Read an order as administrator',
      match: {
        method: 'GET',
        path: '/admin/orders/:orderId',
        headers: { Authorization: 'Bearer admin' },
      },
    }),
  }).adminOrder;

describe('a body filter written with a key the library does not read', () => {
  const declaredWith = (body: unknown) => () =>
    createOperations({ name: 'inventory' }, fakeWiremock().driver, {
      reserveStock: Operation.command({ match: { method: 'POST', path: '/reservations', body } } as never),
    });

  it('is refused, and the former contains is said to be written matches', () => {
    expect(declaredWith({ contains: [{ sku: 'MUG-1' }] })).toThrow(
      'The mock of inventory:reserveStock filters its body with contains, which the library does not read. contains is now written matches. A body filter has two keys, equals for the whole body and matches for some of its fields. A field of the body goes under one of them.',
    );
  });

  it('is refused when a field of the body is written straight under body', () => {
    expect(declaredWith({ sku: 'MUG-1', equals: {} })).toThrow(
      'The mock of inventory:reserveStock filters its body with sku, which the library does not read. A body filter has two keys',
    );
  });
});

describe('pathPattern', () => {
  it('matches a variable segment, and only one', () => {
    const pattern = pathPattern('/orders/:orderId/reservation');

    expect(pattern.test('/orders/order-001/reservation')).toBe(true);
    expect(pattern.test('/orders/a/b/reservation')).toBe(false);
    expect(pattern.test('/orders/order-001/reservation/extra')).toBe(false);
  });

  it('does not interpret regex characters of the path', () => {
    expect(pathPattern('/v1/a.b').test('/v1/axb')).toBe(false);
  });
});

describe('a where that names a path parameter otherwise', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is sent as the query it is, and the run is told once which parameter it looks like', async () => {
    const said: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((text) => (said.push(String(text)), true));
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenParams({ order: 'A' }).succeedsWith(200, { reserved: true });
    await reserveStock(driver).whenParams({ order: 'B' }).succeedsWith(200, { reserved: true });

    expect(posted[0]!.body).toMatchObject({ request: { queryParameters: { order: { equalTo: 'A' } } } });
    expect(said).toEqual([
      'The mock of inventory:reserveStock answers for the param order, which /orders/:orderId/reservation does not name: it is matched as a query parameter. Did you mean orderId?\n',
    ]);
  });
});

describe('whenBody', () => {
  it('equals(…).succeedsWith(200) stubs by body, as a 2xx', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenBody.equals({ warehouseIds: ['w1'] }).succeedsWith(200, { results: [] });

    expect(posted[0]!.body).toMatchObject({
      request: { bodyPatterns: [{ equalToJson: { warehouseIds: ['w1'] }, ignoreArrayOrder: true }] },
      response: { status: 200, jsonBody: { results: [] } },
    });
  });

  it('succeedsWith(200, prev => …) builds on the response already placed for the same body', async () => {
    const { driver, posted } = fakeWiremock();
    const byBody = reserveStock(driver).whenBody.equals({ warehouseIds: ['w1'] });

    await byBody.succeedsWith(200, { results: [] });
    await byBody.succeedsWith(200, (prev: unknown) => ({ ...(prev as object), total: 0 }));

    expect(posted[1]!.body).toMatchObject({ response: { status: 200, jsonBody: { results: [], total: 0 } } });
  });

  it('refuses a rule a Then expects, which a mock cannot compare, quoting the words of the rule', () => {
    const { driver } = fakeWiremock();
    const ruleOf = (written: string) => ({ [EXPECTED_RULE]: { written, nature: 'an instant of the scenario', mockLimit: 'never within a second', verifiedInThen: 'the date', carriesWrittenValues: false } });
    const placedAt = ruleOf('8 days ago');

    expect(() => reserveStock(driver).whenBody.equals({ placedAt })).toThrow(
      'The mock of inventory:reserveStock filters its body on 8 days ago, an instant of the scenario. A mock compares a body as it is written, never within a second. Filter on another field, and verify the date in a Then.',
    );
    expect(() => reserveStock(driver).whenBody.matches({ order: { placedAt: ruleOf('8 days ago or later') } })).toThrow('filters its body on 8 days ago or later, an instant of the scenario');
  });

  it('refuses an expression in a body compared whole, where only a body that holds it can match it', () => {
    const { driver } = fakeWiremock();

    expect(() => reserveStock(driver).whenBody.equals({ sku: /^MUG-/ })).toThrow(
      'The mock of inventory:reserveStock compares its body whole with equals, and gives an expression for sku. Use matches, which compares a text with an expression.',
    );
    expect(() => reserveStock(driver).whenBody.matches({ sku: /^MUG-/ })).not.toThrow();
  });

  it('makes two mocks of two filters that differ by their expression alone', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenBody.matches({ sku: /^MUG-/ }).succeedsWith(200, { reserved: true });
    await reserveStock(driver).whenBody.matches({ sku: /^LAMP-/i }).succeedsWith(200, { reserved: false });

    expect(posted.map(({ body }) => (body as { name: string }).name)).toEqual(['inventory:reserveStock:body:{"matches":[{"sku":"RegExp(/^MUG-/)"}]}', 'inventory:reserveStock:body:{"matches":[{"sku":"RegExp(/^LAMP-/i)"}]}']);
  });

  it('makes two mocks of two oneOf filters, each named by its values', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenBody.matches({ status: oneOf('PAID', 'SHIPPED') }).succeedsWith(200, { reserved: true });
    await reserveStock(driver).whenBody.matches({ status: oneOf('NEW') }).succeedsWith(200, { reserved: false });

    expect(posted.map(({ body }) => (body as { name: string }).name)).toEqual([
      'inventory:reserveStock:body:{"matches":[{"status":"ValueIs.oneOf(\\"PAID\\", \\"SHIPPED\\")"}]}',
      'inventory:reserveStock:body:{"matches":[{"status":"ValueIs.oneOf(\\"NEW\\")"}]}',
    ]);
  });

  it('refuses at declaration a body filter it would refuse on the mock', () => {
    const { driver } = fakeWiremock();
    const declared = { reserveStock: Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/reservations', body: { matches: [{ order: { sku: /^MUG-/ } }] } } }) };

    expect(() => createOperations({ name: 'inventory' }, driver, declared)).toThrow('The mock of inventory:reserveStock filters its body on the object given for order, which a mock compares as it is written');
  });

  it('unavailable() sets a 503 for that body', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenBody.equals({ warehouseIds: ['w1'] }).unavailable();

    expect(posted[0]!.body).toMatchObject({ response: { status: 503 } });
  });
});

function fixtureFile(name: string, bytes: Uint8Array): string {
  const path = join(mkdtempSync(join(tmpdir(), 'operation-file-')), name);
  writeFileSync(path, bytes);
  return path;
}

describe('a success answered by a file', () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff]);

  it('serves the bytes of the file, its type told by its extension', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).succeedsWithFile(200, fixtureFile('beach.jpg', JPEG));

    expect(posted[0]!.body).toMatchObject({ response: { status: 200, headers: { 'Content-Type': 'image/jpeg' }, base64Body: '/9j/' } });
  });

  it('answers for one resource when given its parameters, like succeedsWith(200, body) behind whenParams', async () => {
    const { driver, posted } = fakeWiremock();

    await linesOf(driver).whenParams({ orderId: 'order-a' }).succeedsWithFile(200, fixtureFile('export.bin', JPEG), { contentType: 'application/octet-stream' });

    expect(posted[0]!.body).toMatchObject({
      request: { urlPathPattern: '/orders/order-a/lines/[^/]+' },
      response: { status: 200, headers: { 'Content-Type': 'application/octet-stream' } },
    });
  });

  it('is refused at the Given when the file does not exist', async () => {
    const { driver, posted } = fakeWiremock();

    await expect(reserveStock(driver).succeedsWithFile(200, 'fixtures/missing.png')).rejects.toThrow(/fixtures\/missing\.png/);
    expect(posted).toEqual([]);
  });

  it('answers a request told by its body with a file', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).whenBody.equals({ warehouseIds: ['w1'] }).succeedsWithFile(200, fixtureFile('beach.jpg', JPEG));

    expect(posted[0]!.body).toMatchObject({
      request: { bodyPatterns: [{ equalToJson: { warehouseIds: ['w1'] }, ignoreArrayOrder: true }] },
      response: { status: 200, base64Body: '/9j/' },
    });
  });

  it('counts as a stubbed success, like succeeds', async () => {
    forgetStubbedQueries();
    const { driver } = fakeWiremock();
    const thumbnails = createOperations({ name: 'photos' }, driver, {
      thumbnail: Operation.query({ description: 'Read a thumbnail', match: { method: 'GET', path: '/thumbnails/:id' } }),
    }).thumbnail;

    await thumbnails.succeedsWithFile(200, fixtureFile('beach.jpg', JPEG));

    expect(stubbedQueries().map((query) => query.name)).toContain(thumbnails.name);
  });
});

describe('a system declared with Systems.X.with({ name, operations })', () => {
  afterEach(() => forgetDrivers());

  const readStockOfWarehouses = Operation.command({
    description: 'Read the stock of warehouses',
    match: { method: 'POST', path: '/public/stock/query' },
  });

  it('exposes its declared operations on the instance of a subclass with behaviour', async () => {
    class InventoryPublic extends ExternalApiSystem.with({ name: 'inventory-public', operations: { readStockOfWarehouses } }) {
      async recordedQueries(): Promise<number> {
        return (await this.driver.recorded('inventory-public:readStockOfWarehouses')).length;
      }
    }

    const inventoryPublic = InventoryPublic.create();
    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });
    await inventoryPublic.readStockOfWarehouses.succeedsWith(200);

    expect(inventoryPublic.name).toBe('inventory-public');
    expect(posted).toHaveLength(1);
    expect(typeof inventoryPublic.recordedQueries).toBe('function');
  });

  it('takes its name from the declaration, written once', () => {
    class InventoryPublic extends ExternalApiSystem.with({
      backend: 'inventory',
      name: 'public-api',
      operations: { readStockOfWarehouses },
    }) {}

    const inventoryPublic = InventoryPublic.create();

    expect(inventoryPublic.name).toBe('inventory:public-api');
    expect(inventoryPublic.leaves.map((leaf) => leaf.name)).toEqual(['inventory:public-api:readStockOfWarehouses']);
  });

  it('keeps the family of the base it extends', () => {
    class Mailbox extends MailboxSystem.with({ name: 'mail:outbox', operations: { report: readStockOfWarehouses } }) {}

    const mailbox = Mailbox.create();

    expect(mailbox).toBeInstanceOf(MailboxSystem);
    expect(mailbox.family).toBe('mail');
    expect(mailbox.leaves.map((leaf) => leaf.name)).toEqual(['mail:outbox:report']);
  });

  // The delta of the whole API reads each command by its declared name.
  it('gives the delta of the whole API by command, its queries left out', async () => {
    const reserveStock = Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/reservations' } });
    const findProduct = Operation.query({ description: 'Find a product', match: { method: 'GET', path: '/products' } });
    const received: { url: string; method: string }[] = [];
    useDrivers({ http: fakeWiremock(received).driver });
    const inventory = ExternalApiSystem.create({ name: 'inventory', operations: { reserveStock, findProduct } });

    const mark = await inventory.mark();
    // The journal is read once per turn of the event loop, as during a real When.
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push({ url: '/reservations', method: 'POST' });
    const delta = await inventory.since(mark);

    expect(delta.reserveStock).toHaveLength(1);
    expect('findProduct' in delta).toBe(false);
  });

  // "No mail is sent" let a mail of an undeclared template through.
  describe('the calls on its routes that no command recognises', () => {
    const orderConfirmed = Operation.command({
      description: 'Send an order-confirmed mail',
      match: { method: 'POST', path: '/mail', body: { matches: [{ template: 'order-confirmed' }] } },
    });

    async function deltaAfter(calls: { url: string; method: string; body?: unknown }[]) {
      const received: { url: string; method: string; body?: unknown }[] = [];
      useDrivers({ http: fakeWiremock(received).driver });
      class Mailbox extends MailboxSystem.with({ name: 'mail:outbox', operations: { orderConfirmed } }) {}
      const mailbox = Mailbox.create();
      const mark = await mailbox.mark();
      await new Promise((resolve) => setTimeout(resolve, 0));
      received.push(...calls);
      return { mailbox, delta: await mailbox.since(mark) };
    }

    it('counts them in the whole system, so that none() sees a mail nobody declared', async () => {
      const { delta } = await deltaAfter([recordedRequest({ url: '/mail', method: 'POST', bodyText: JSON.stringify({ template: 'password-reset' }) })]);

      expect(countOf(delta)).toBe(1);
      expect(delta.byLeaf['mail:outbox:undeclared']).toHaveLength(1);
    });

    it('leaves out a call a command recognises, and one on another route', async () => {
      const { delta } = await deltaAfter([
        recordedRequest({ url: '/mail', method: 'POST', bodyText: JSON.stringify({ template: 'order-confirmed' }) }),
        { url: '/products', method: 'GET' },
      ]);

      expect(delta.byLeaf['mail:outbox:undeclared']).toEqual([]);
      expect(delta.orderConfirmed).toHaveLength(1);
    });

    it('adds no such part when no command filters on the body: every call on its routes is recognised', () => {
      const inventory = ExternalApiSystem.create({ name: 'inventory', operations: { readStockOfWarehouses } });

      expect(inventory.leaves.map((leaf) => leaf.name)).toEqual(['inventory:readStockOfWarehouses']);
    });
  });

  it('refuses an operation named byLeaf, which would hide the other commands', () => {
    const byLeaf = Operation.command({ description: 'A badly named command', match: { method: 'POST', path: '/x' } });

    expect(() => ExternalApiSystem.create({ name: 'inventory', operations: { byLeaf } })).toThrow(/names a part "byLeaf"/);
  });

  it('is created without a driver and resolves http on use', () => {
    forgetDrivers();
    class Inventory extends ExternalApiSystem.with({ name: 'inventory', operations: { readStockOfWarehouses } }) {}

    expect(() => Inventory.create()).not.toThrow();
  });
});

describe('canonical identity backend:name', () => {
  const reserveStockDecl = Operation.command({
    description: 'Reserve stock',
    match: { method: 'POST', path: '/reservation' },
  });

  it('without a backend, the operation name stays name:key, backward compatible', () => {
    const { reserveStock } = createOperations({ name: 'inventory' }, fakeWiremock().driver, { reserveStock: reserveStockDecl });
    expect(reserveStock.name).toBe('inventory:reserveStock');
  });

  it('with a backend, the operation name becomes backend:name:key', () => {
    const { reserveStock } = createOperations({ backend: 'inventory', name: 'reservations' }, fakeWiremock().driver, {
      reserveStock: reserveStockDecl,
    });
    expect(reserveStock.name).toBe('inventory:reservations:reserveStock');
  });

  // `name` is for display (with the operation); `systemKey` is the canonical identity of the system ALONE, the key
  // joining an observation to its declaration (sequence view).
  it('exposes systemKey, the canonical identity of the system, without the operation', () => {
    const { reserveStock } = createOperations({ backend: 'inventory', name: 'reservations' }, fakeWiremock().driver, {
      reserveStock: reserveStockDecl,
    });
    expect(reserveStock.systemKey).toBe('inventory:reservations');
  });

  it('ExternalApiSystem.create names the instance by the canonical key, prefix of the leaves', () => {
    const reservationsApi = ExternalApiSystem.create({ backend: 'inventory', name: 'reservations', operations: { reserveStock: reserveStockDecl } });
    expect(reservationsApi.name).toBe('inventory:reservations');
    expect(reservationsApi.leaves.map((leaf) => leaf.name)).toEqual(['inventory:reservations:reserveStock']);
  });
});

describe('Query — observed input', () => {
  const readOrderDecl = Operation.query({
    description: 'Read an order',
    match: { method: 'GET', path: '/orders/:orderId' },
  });

  it('is observable, mirroring a Command: mark/since and the journal shape', () => {
    const { readOrder } = createOperations({ name: 'inventory' }, fakeWiremock().driver, { readOrder: readOrderDecl });

    expect(typeof readOrder.mark).toBe('function');
    expect(typeof readOrder.since).toBe('function');
    expect(readOrder.form).toBe('journal');
  });

  it('its delta returns what was read during the window, the consumed response', async () => {
    const received: { request: { url: string; method: string }; response: { status: number; body: string } }[] = [];
    const client: WiremockAdminClient = {
      async getJson<T>(path: string): Promise<T> {
        if (path.startsWith('/__admin/mappings')) return { mappings: [{ name: 'inventory:readOrder', id: 'stub-1' }] } as T;
        return { requests: received } as T;
      },
      async postJson<T>(): Promise<T> {
        return { id: 'stub-1' } as T;
      },
      async putJson<T>(): Promise<T> {
        return undefined as T;
      },
      async deleteJson<T>(): Promise<T> {
        return undefined as T;
      },
      async putText(): Promise<void> {},
    };
    const { readOrder } = createOperations({ name: 'inventory' }, WiremockDriver.of(client), { readOrder: readOrderDecl });

    const mark = await readOrder.mark();
    // Reading by route shares the call journal, and that cache is released on the next loop turn: let it go, as a real
    // scenario does whose calls leave during the `When`.
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push({ request: { url: '/orders/s1', method: 'GET' }, response: { status: 200, body: '{"owners":[]}' } });
    const read = await readOrder.since(mark);

    expect(read.map((request) => request.url)).toEqual(['/orders/s1']);
    expect(read[0]?.responseBody).toEqual({ owners: [] });
    expect(read[0]?.responseBodyText).toBe('{"owners":[]}');
  });

  it('is never a leaf of the composite: a read is not an effect', () => {
    const inventory = ExternalApiSystem.create({
      name: 'inventory',
      operations: {
        reserveStock: Operation.command({ description: 'Reserve', match: { method: 'POST', path: '/reservation' } }),
        readOrder: readOrderDecl,
      },
    });
    const leaves = inventory.leaves.map((leaf) => leaf.name);

    expect(leaves).toContain(inventory.reserveStock.name);
    expect(leaves).not.toContain(inventory.readOrder.name);
  });
});

describe('Command', () => {
  it('carries the business description, not the route', () => {
    expect(reserveStock(fakeWiremock().driver).description).toBe(
      'Reserve the stock of an order',
    );
  });

  // The operation carries the identity of the interaction; the scenario decides the external API's answer.
  it('makes the external API answer, without undoing the background', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).failsWith(403, { reason: 'order locked' });

    expect(posted).toHaveLength(1);
    expect(posted[0]!.path).toBe('/__admin/mappings');
    expect(posted[0]!.body).toMatchObject({
      priority: 1,
      request: { method: 'POST', urlPathPattern: '/orders/[^/]+/reservation' },
      response: { status: 403, jsonBody: { reason: 'order locked' } },
    });
  });

  // The 2xx status of a success is implicit, the status of a failure explicit and readable at a glance.
  it('succeeds sets a 2xx response with the given body', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).succeedsWith(200, { reserved: true });

    expect(posted[0]!.body).toMatchObject({ response: { status: 200, jsonBody: { reserved: true } } });
  });

  it('failsWith sets the explicit failure status', async () => {
    const { driver, posted } = fakeWiremock();

    await reserveStock(driver).failsWith(502);

    expect(posted[0]!.body).toMatchObject({ response: { status: 502 } });
  });

  it('unknownResource sets a 404, unavailable a 503', async () => {
    const a = fakeWiremock();
    await reserveStock(a.driver).unknownResource();
    expect(a.posted[0]!.body).toMatchObject({ response: { status: 404 } });

    const b = fakeWiremock();
    await reserveStock(b.driver).unavailable();
    expect(b.posted[0]!.body).toMatchObject({ response: { status: 503 } });
  });

  it('succeeds and failsWith target a resource like mock', async () => {
    const { driver, posted } = fakeWiremock();

    await linesOf(driver).whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: ['mug'] });
    await linesOf(driver).whenParams({ orderId: 'order-b' }).failsWith(404);

    expect(posted[0]!.body).toMatchObject({
      request: { urlPathPattern: '/orders/order-a/lines/[^/]+' },
      response: { status: 200, jsonBody: { lines: ['mug'] } },
    });
    expect(posted[1]!.body).toMatchObject({
      request: { urlPathPattern: '/orders/order-b/lines/[^/]+' },
      response: { status: 404 },
    });
  });

  // A client that encodes its URL sends `%40` for `@`: the stub posed with the e-mail as written must still answer it.
  it('recognises a bound value as written and as an encoded URL sends it', async () => {
    const { driver, posted } = fakeWiremock();

    await linesOf(driver).whenParams({ orderId: 'alice@demo-shop.test' }).succeedsWith(200, { lines: [] });

    const pattern = (posted[0]!.body as { request: { urlPathPattern: string } }).request.urlPathPattern;
    expect(new RegExp(`^${pattern}$`).test('/orders/alice@demo-shop.test/lines/1')).toBe(true);
    expect(new RegExp(`^${pattern}$`).test('/orders/alice%40demo-shop.test/lines/1')).toBe(true);
    expect(new RegExp(`^${pattern}$`).test('/orders/bob%40demo-shop.test/lines/1')).toBe(false);
  });

  it('keeps a bound value that needs no encoding as a single form', async () => {
    const { driver, posted } = fakeWiremock();

    await linesOf(driver).whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: [] });

    expect(posted[0]!.body).toMatchObject({ request: { urlPathPattern: '/orders/order-a/lines/[^/]+' } });
  });

  describe('the stub set for a resource', () => {
    // Without a bound value, two succeedsWith(200) of one scenario carry the same pattern and priority: nothing can return
    // Alice for one order and Bob for the other.
    it('fixes the named parameter and leaves the others free', async () => {
      const { driver, posted } = fakeWiremock();

      await linesOf(driver).whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: ['mug'] });

      expect(posted[0]!.body).toMatchObject({
        request: { urlPathPattern: '/orders/order-a/lines/[^/]+' },
      });
    });

    it('sets two distinct stubs for two distinct values', async () => {
      const { driver, posted, updated } = fakeWiremock();
      const operation = linesOf(driver);

      await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: ['mug'] });
      await operation.whenParams({ orderId: 'order-b' }).succeedsWith(200, { lines: ['tee'] });

      expect(updated).toHaveLength(0);
      expect(posted.map((p) => (p.body as { name: string }).name)).toEqual([
        'inventory:lines-scenario-orderId=order-a',
        'inventory:lines-scenario-orderId=order-b',
      ]);
    });

    // A background grows from one Given to the next ("the order has a parcel", then "it has these items"). Stacking two
    // mappings of the same priority on the same pattern would let insertion order decide.
    it('updates its own rather than stacking a second one', async () => {
      const { driver, posted, deleted } = fakeWiremock();
      const operation = linesOf(driver);

      await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: [] });
      await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, { lines: ['mug'] });

      expect(deleted).toEqual(['/__admin/mappings/id-1']);
      expect(posted[1]!.body).toMatchObject({ id: 'id-1', response: { jsonBody: { lines: ['mug'] } } });
    });

    it('recognizes the same resource whatever the order of the parameters', async () => {
      const { driver, deleted } = fakeWiremock();
      const operation = reservationsOf(driver);

      await operation.whenParams({ orderId: 'o1', sku: 'mug' }).succeedsWith(200, {});
      await operation.whenParams({ sku: 'mug', orderId: 'o1' }).succeedsWith(200, {});

      expect(deleted).toEqual(['/__admin/mappings/id-1']);
    });

    // The operation declares its path and query parameters; the caller need not know which is which.
    it('translates a parameter declared outside the path into a query parameter', async () => {
      const { driver, posted } = fakeWiremock();

      await searchOf(driver).whenParams({ status: 'ACTIVE' }).succeedsWith(200, {});

      expect(posted[0]!.body).toMatchObject({
        request: { urlPathPattern: '/orders', queryParameters: { status: { equalTo: 'ACTIVE' } } },
      });
    });

    // The external API answers only the admin token: a scenario must fail if the application stops sending it.
    it('carries the header constraint of the operation over to the stub', async () => {
      const { driver, posted } = fakeWiremock();

      await adminOrderOf(driver).whenParams({ orderId: 'order-a' }).succeedsWith(200, {});

      expect(posted[0]!.body).toMatchObject({
        request: { headers: { Authorization: { equalTo: 'Bearer admin' } } },
      });
    });

    it('does not interpret regex characters of a bound value', async () => {
      const { driver, posted } = fakeWiremock();

      await linesOf(driver).whenParams({ orderId: 'a.b' }).succeedsWith(200, {});

      expect(posted[0]!.body).toMatchObject({
        request: { urlPathPattern: '/orders/a\\.b/lines/[^/]+' },
      });
    });
  });

  // One stub may serve several interactions: the pattern identifies, not the stub.
  it('keeps only the calls that match its pattern', async () => {
    const { driver } = fakeWiremock([
      { url: '/orders/o1/reservation', method: 'POST' },
      { url: '/orders/o1/reservation', method: 'GET' },
      { url: '/mailer/v1/messages', method: 'POST' },
    ]);
    const operation = reserveStock(driver);

    const mark = await operation.mark();

    expect(mark.at).toBe(1);
  });

  describe('the read framed on the act', () => {
    it('returns what the When block sent', async () => {
      const { driver } = fakeWiremock();
      const operation = reserveStock(driver);
      useWindow(async () => [recordedRequest({ url: '/orders/o1/reservation', method: 'POST', bodyText: '' })] as never);

      expect(await operation.requests()).toEqual([
        recordedRequest({ url: '/orders/o1/reservation', method: 'POST', bodyText: '' }),
      ]);
    });

    // Without activation, politely lying by reading the whole journal would be worse than failing.
    it('refuses to answer outside any observation', async () => {
      const { driver } = fakeWiremock();

      await expect(reserveStock(driver).requests()).rejects.toThrow(/No observation in progress/);
    });
  });
});

describe('createOperations', () => {
  // The name comes from the key: the declaration reads on its own, the binding places it.
  it('names each operation after its key and its system', () => {
    const { driver } = fakeWiremock();

    const bound = createOperations({ name: 'inventory' }, driver, {
      reserveStock: declaredReserveStock,
      stockLevels: Operation.command({
        description: 'Read the stock levels',
        match: { method: 'GET', path: '/stock' },
      }),
    });

    expect(bound.reserveStock.name).toBe('inventory:reserveStock');
    expect(bound.stockLevels.name).toBe('inventory:stockLevels');
  });

  it('keeps the description of the declaration', () => {
    const { driver } = fakeWiremock();

    const bound = createOperations({ name: 'inventory' }, driver, { reserveStock: declaredReserveStock });

    expect(bound.reserveStock.description).toBe('Reserve the stock of an order');
  });

  // Two views may serve the same declaration: the binding says which driver reaches it, not the declaration.
  it('binds the same declaration to two distinct systems', () => {
    const first = fakeWiremock().driver;
    const second = fakeWiremock().driver;

    const a = createOperations({ name: 'inventory' }, first, { reserveStock: declaredReserveStock });
    const b = createOperations({ name: 'partner' }, second, { reserveStock: declaredReserveStock });

    expect(a.reserveStock).not.toBe(b.reserveStock);
    expect(b.reserveStock.name).toBe('partner:reserveStock');
  });
});

describe('identity by body', () => {
  const reserveOnHand = Operation.command({
    description: 'Reserve stock on hand',
    match: {
      method: 'POST',
      path: '/orders/:orderId/lines/:sku/reservations',
      body: { matches: [{ expectedBack: null }] },
    },
  });

  const bind = (driver: WiremockDriver) =>
    createOperations({ name: 'inventory' }, driver, { reserveOnHand }).reserveOnHand;

  const call = (body: unknown) => (recordedRequest({
    url: '/orders/o1/lines/mug/reservations',
    method: 'POST',
    bodyText: JSON.stringify(body),
  }));

  // "Reserve stock on hand" is an act the domain names: an operation, not a filter applied afterwards.
  it('keeps only the calls whose body matches', async () => {
    const { driver } = fakeWiremock([
      call([{ sku: 'MUG', expectedBack: null }]),
      call([{ sku: 'MUG', expectedBack: '2026-12-01' }]),
    ]);

    expect((await bind(driver).mark()).at).toBe(1);
  });

  it('refuses an unreadable body rather than counting it', async () => {
    const { driver } = fakeWiremock([recordedRequest({ url: '/orders/o1/lines/mug/reservations', method: 'POST', bodyText: 'pas du json' })]);

    expect((await bind(driver).mark()).at).toBe(0);
  });

  // Refusing silently would cost whoever debugs an hour: the application did call the route.
  it('notes the calls that reached the route without the right body', async () => {
    const { driver } = fakeWiremock([call([{ sku: 'MUG', expectedBack: '2026-12-01' }])]);

    expect(await bind(driver).nearMissesNote()).toMatch(/1 call\(s\) reached the route without matching the expected body[\s\S]*expectedBack/);
  });

  it('notes why a call announcing JSON did not match: its body is not JSON', async () => {
    const { driver } = fakeWiremock([
      { url: '/orders/o1/lines/mug/reservations', method: 'POST', body: '[{"sku":', headers: { 'Content-Type': 'application/json' } },
    ] as never);

    expect(await bind(driver).nearMissesNote()).toMatch(/unreadable: .*announced as application\/json, but it is not JSON/);
  });

  it('notes nothing when the route was not hit', async () => {
    const { driver } = fakeWiremock([]);

    expect(await bind(driver).nearMissesNote()).toBeUndefined();
  });

  // The same declaration recognizes the call and simulates it.
  it('translates its body constraint into a stub', async () => {
    const { driver, posted } = fakeWiremock();

    await bind(driver).failsWith(403);

    expect(posted[0]!.body).toMatchObject({
      request: { bodyPatterns: [{ matchesJsonPath: '$..[?(@["expectedBack"] == null)]' }] },
    });
  });
});

describe('identity by one of several values', () => {
  // One business concept, a "report" mail, carried by several technical values: one operation, a ValueIs.oneOf.
  const report = Operation.command({
    description: 'Send a report mail',
    match: { method: 'POST', path: '/mailer/v1/messages', body: { matches: [{ noticeId: oneOf(4101, 4102) }] } },
  });

  const bind = (driver: WiremockDriver) =>
    createOperations({ name: 'mailer' }, driver, { report }).report;

  const mail = (noticeId: number) => (recordedRequest({
    url: '/mailer/v1/messages',
    method: 'POST',
    bodyText: JSON.stringify({ noticeId }),
  }));

  it('recognizes a body whose field holds one of the values', async () => {
    const { driver } = fakeWiremock([mail(4101), mail(4102), mail(9999)]);

    expect((await bind(driver).mark()).at).toBe(2);
  });

  it('notes the expected oneOf by its values under an ordinary name, and masks it under a sensitive one', async () => {
    const mailOf = (filter: Record<string, unknown>) =>
      createOperations({ name: 'mailer' }, fakeWiremock([mail(9999)]).driver, { report: Operation.command({ description: 'Send a report mail', match: { method: 'POST', path: '/mailer/v1/messages', body: { matches: [filter] } } }) }).report;

    expect(await mailOf({ noticeId: oneOf(4101, 4102) }).nearMissesNote()).toContain('expected: [{"noticeId":"ValueIs.oneOf(4101, 4102)"}]');
    expect(await mailOf({ password: oneOf('s3cret', 'hunter2') }).nearMissesNote()).not.toContain('s3cret');
  });

  it('translates the oneOf into a stub disjunction', async () => {
    const { driver, posted } = fakeWiremock();

    await bind(driver).succeedsWith(200);

    expect(posted[0]!.body).toMatchObject({
      request: { bodyPatterns: [{ matchesJsonPath: '$..[?((@["noticeId"] == 4101 || @["noticeId"] == 4102))]' }] },
    });
  });
});

describe('the path parameters', () => {
  // `url.includes('order-1')` matches "order-10": a silent false positive in an assertion.
  it('extracts the named segments instead of a substring', () => {
    expect(pathParameters('/orders/:orderId/lines/:sku/reservations', '/orders/order-1/lines/tee/reservations'))
      .toEqual({ orderId: 'order-1', sku: 'tee' });
  });

  it('gives a path parameter decoded, as the scenario posed it', () => {
    expect(pathParameters('/delivery-addresses/:customer', '/delivery-addresses/alice%40demo-shop.test')).toEqual({ customer: 'alice@demo-shop.test' });
  });

  it('leaves a segment that is not a valid encoding as it came', () => {
    expect(pathParameters('/files/:name', '/files/100%')).toEqual({ name: '100%' });
  });

  it('returns nothing when the path does not match', () => {
    expect(pathParameters('/orders/:orderId/reservations', '/autre/chose')).toEqual({});
  });

  it('returns them from a received call', async () => {
    const { driver } = fakeWiremock();
    const operation = reserveStock(driver);

    expect(operation.parametersOf(recordedRequest({ url: '/orders/o7/reservation?x=1', method: 'POST', bodyText: '' })))
      .toEqual({ orderId: 'o7' });
  });
});

describe('parameter names, known to the compiler', () => {
  const reserveStock2 = Operation.command({
    description: 'Reserve the stock of an order line',
    match: { method: 'POST', path: '/orders/:orderId/lines/:sku/reservations' },
    query: ['warehouse'],
  });

  const call = (url: string) => (recordedRequest({ url, method: 'POST', bodyText: '' }));

  it('extracts the path and query parameters', () => {
    const { driver } = fakeWiremock();
    const operation = createOperations({ name: 'inventory' }, driver, { reserveStock2 }).reserveStock2;

    expect(operation.parametersOf(call('/orders/o1/lines/mug/reservations?warehouse=W1'))).toEqual({
      orderId: 'o1',
      sku: 'mug',
      warehouse: 'W1',
    });
  });

  it('gives a call its route and query parameters apart, and its decoded body', () => {
    const { driver } = fakeWiremock();
    const operation = createOperations({ name: 'inventory' }, driver, { reserveStock2 }).reserveStock2;
    const request = recordedRequest({ url: '/orders/o1/lines/mug%20blue/reservations?warehouse=W1', method: 'POST', bodyText: '{"days":3}' });

    const received = operation.callOf(request);

    expect(received.params).toEqual({ orderId: 'o1', sku: 'mug blue' });
    expect(received.query).toEqual({ warehouse: 'W1' });
    expect(received.body).toEqual({ days: 3 });
    expect(received.request).toBe(request);
  });

  it('leaves out a declared query parameter the call does not carry', () => {
    const { driver } = fakeWiremock();
    const operation = createOperations({ name: 'inventory' }, driver, { reserveStock2 }).reserveStock2;

    expect(operation.callOf(call('/orders/o1/lines/mug/reservations')).query).toEqual({});
  });

  it('types the route and the query apart, at compile time', () => {
    const { driver } = fakeWiremock();
    const operation = createOperations({ name: 'inventory' }, driver, { reserveStock2 }).reserveStock2;
    const received = operation.callOf(call('/orders/o1/lines/mug/reservations'));

    const typeCheckOnly = () => {
      const routed: string = received.params.orderId;
      // @ts-expect-error — "warehouse" is a query parameter, not a route one.
      void received.params.warehouse;
      // @ts-expect-error — "orderID" is not declared; "orderId" is.
      void received.params.orderID;
      return routed;
    };
    void typeCheckOnly;
  });
});

describe('Query', () => {
  const declaredReadOrder = Operation.query({
    description: 'Read an order',
    match: { method: 'GET', path: '/orders/:orderId' },
  });

  const readOrder = (driver: WiremockDriver): Query<'orderId'> =>
    createOperations({ name: 'inventory' }, driver, { readOrder: declaredReadOrder }).readOrder;

  it('createOperations produces a Query from a QueryDeclaration', () => {
    const { driver } = fakeWiremock();
    const operation = readOrder(driver);
    expect(operation).toBeInstanceOf(Query);
  });

  it('carries the business description', () => {
    const { driver } = fakeWiremock();
    expect(readOrder(driver).description).toBe('Read an order');
  });

  it('is named after its key and its system', () => {
    const { driver } = fakeWiremock();
    expect(readOrder(driver).name).toBe('inventory:readOrder');
  });

  it('makes the external API answer for a resource', async () => {
    const { driver, posted } = fakeWiremock();

    await readOrder(driver).whenParams({ orderId: 'order-a' }).succeedsWith(200, { name: 'Order A' });

    expect(posted).toHaveLength(1);
    expect(posted[0]!.body).toMatchObject({
      request: { urlPathPattern: '/orders/order-a' },
      response: { status: 200, jsonBody: { name: 'Order A' } },
    });
  });

  it('makes the external API answer without a resource parameter', async () => {
    const { driver, posted } = fakeWiremock();

    await readOrder(driver).failsWith(404);

    expect(posted).toHaveLength(1);
    expect(posted[0]!.body).toMatchObject({ response: { status: 404 } });
  });

  // Accumulating from one Given to the next needs no module state: the previous body is handed to the caller, who
  // builds the next one on top.
  it('succeedsWith(200, prev => …) accumulates from the previous body', async () => {
    const { driver, posted } = fakeWiremock();
    const operation = readOrder(driver);

    await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, { name: 'Order A' });
    await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, (prev: unknown) => ({ ...(prev as object), country: 'FR' }));

    expect(posted).toHaveLength(2);
    expect(posted[1]!.body).toMatchObject({
      response: { jsonBody: { name: 'Order A', country: 'FR' } },
    });
  });

  // `prev` stays empty after a scenario's cleanup, so a context does not leak into the next.
  it('gives an empty prev on the first call and after resetPlaced', async () => {
    const { driver, posted } = fakeWiremock();
    const operation = readOrder(driver);
    const seen = (prev: unknown) => ({ seen: prev ?? 'vide' });

    await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, seen);
    expect(posted[0]!.body).toMatchObject({ response: { jsonBody: { seen: 'vide' } } });

    await driver.resetPlaced();

    await operation.whenParams({ orderId: 'order-a' }).succeedsWith(200, seen);
    expect(posted).toHaveLength(2);
    expect(posted[1]!.body).toMatchObject({ response: { jsonBody: { seen: 'vide' } } });
  });

  it('extracts the path parameters', () => {
    const { driver } = fakeWiremock();
    const operation = readOrder(driver);

    expect(operation.parametersOf(recordedRequest({ url: '/orders/order-7', method: 'GET', bodyText: '' }))).toEqual({
      orderId: 'order-7',
    });
  });
});

// The corpus declares its operations as instance fields built at import; `createOperations`
// without a driver must not read the registry before initSemantics injected it.
describe('createOperations without a driver — http resolved on use', () => {
  afterEach(() => forgetDrivers());

  const readOrderDecl = Operation.query({
    description: 'Read an order',
    match: { method: 'GET', path: '/orders/:orderId' },
  });

  it('builds without any injected driver', () => {
    forgetDrivers();

    expect(() => createOperations({ name: 'inventory' }, { readOrder: readOrderDecl })).not.toThrow();
  });

  it('throws a clear sentence on use when no http driver is plugged in', () => {
    forgetDrivers();
    const { readOrder } = createOperations({ name: 'inventory' }, { readOrder: readOrderDecl });

    // Synchronous fail-fast: internal callers `await`, which catches it.
    expect(() => readOrder.succeedsWith(200, { orderId: 'order-7' })).toThrow(/driver.*http/i);
  });

  it('resolves the injected driver on use, like the threaded form', async () => {
    const { driver, posted } = fakeWiremock();
    // Declared BEFORE the injection, as when a corpus module loads.
    const { readOrder } = createOperations({ name: 'inventory' }, { readOrder: readOrderDecl });

    useDrivers({ http: driver });
    await readOrder.succeedsWith(200, { orderId: 'order-7' });

    expect(posted).toHaveLength(1);
  });

  it('a declared system is created before any driver and resolves it on use', async () => {
    forgetDrivers();
    const inventory = ExternalApiSystem.create({ name: 'inventory', operations: { reserveStock: declaredReserveStock } });

    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });
    await inventory.reserveStock.succeedsWith(200, { orderId: 'order-a' });

    expect(posted).toHaveLength(1);
  });
});

// The recommended path surfaces the SYSTEM (automatic composite of the effects), not the bag of
// operations.
describe('Systems.ExternalApi.create — the inline factory', () => {
  afterEach(() => forgetDrivers());

  const reserveStock = Operation.command({
    description: 'Reserve stock',
    match: { method: 'POST', path: '/orders/:orderId/reservation' },
  });
  const readOrder = Operation.query({
    description: 'Read an order',
    match: { method: 'GET', path: '/orders/:orderId' },
  });

  it('exposes the operations on the instance, without a subclass', async () => {
    const inventory = ExternalApiSystem.create({ name: 'inventory', operations: { reserveStock, readOrder } });

    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });
    await inventory.reserveStock.succeedsWith(200, { orderId: 'order-a' });

    expect(posted).toHaveLength(1);
  });

  it('is the composite of its outgoing effects: the commands, never the queries', () => {
    const inventory = ExternalApiSystem.create({ name: 'inventory', operations: { reserveStock, readOrder } });

    const leaves = inventory.leaves.map((leaf) => leaf.name);
    expect(leaves).toContain(inventory.reserveStock.name);
    expect(leaves).not.toContain(inventory.readOrder.name);
  });

  it('gives an empty composite for a query-only API, exact and harmless', () => {
    const carrier = ExternalApiSystem.create({ name: 'carrier', operations: { readOrder } });

    expect(carrier.leaves).toEqual([]);
  });

  it('builds without a driver, resolves http on use', () => {
    forgetDrivers();

    expect(() => ExternalApiSystem.create({ name: 'inventory', operations: { reserveStock } })).not.toThrow();
  });
});

// A mailbox without behaviour of its own is declared in one line, as every other family is.
describe('Systems.Mailbox.create — the inline factory', () => {
  afterEach(() => forgetDrivers());

  const sendOrderConfirmed = Operation.command({
    description: 'Send an order-confirmed mail',
    match: { method: 'POST', path: '/mail/v1/send', body: { matches: [{ template: 'order-confirmed' }] } },
  });

  it('exposes the operations on the instance, without a subclass', async () => {
    const outbox = Systems.Mailbox.create({ name: 'mail:outbox', operations: { sendOrderConfirmed } });

    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });
    await outbox.sendOrderConfirmed.succeedsWith(200);

    expect(posted).toHaveLength(1);
  });

  it('is a mailbox, the composite of the mails it sends', () => {
    const outbox = Systems.Mailbox.create({ name: 'mail:outbox', operations: { sendOrderConfirmed } });

    expect(outbox).toBeInstanceOf(MailboxSystem);
    expect(outbox.family).toBe('mail');
    expect(outbox.leaves.map((leaf) => leaf.name)).toContain(outbox.sendOrderConfirmed.name);
    expect(backendOf(outbox)).toBe('mail:outbox');
  });
});

describe('an external API operation, declared outside systems', () => {
  it('is recognised, command or query, and nothing else is', () => {
    const { driver } = fakeWiremock();
    const api = createOperations({ name: 'inventory' }, driver, {
      reserve: Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/reservations' } }),
      read: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders' } }),
    });

    expect(isApiOperation(api.reserve)).toBe(true);
    expect(isApiOperation(api.read)).toBe(true);
    expect(isApiOperation({ name: 'inventory:reserve' })).toBe(false);
  });
});

describe('a system measured by its calls', () => {
  it('is an external API or a mailbox, never a view of state', () => {
    expect(isOperationSystem(ExternalApiSystem.create({ name: 'inventory', operations: {} }))).toBe(true);
    expect(isOperationSystem(Systems.Mailbox.with({ name: 'mail:outbox', operations: {} }).create())).toBe(true);
    expect(isOperationSystem(Systems.SqlDatabase.create({ name: 'db:orders', tables: {} }))).toBe(false);
  });
});

describe('the backend that holds the URL of a system measured by its calls', () => {
  it('is the backend it declares', () => {
    expect(backendOf(ExternalApiSystem.create({ backend: 'inventory', name: 'admin', operations: {} }))).toBe('inventory');
  });

  it('is its name when it declares no backend', () => {
    expect(backendOf(ExternalApiSystem.create({ name: 'payments', operations: {} }))).toBe('payments');
  });

  it('keeps the colons of the name and of the backend', () => {
    expect(backendOf(Systems.Mailbox.with({ name: 'mail:outbox', operations: {} }).create())).toBe('mail:outbox');
    expect(backendOf(ExternalApiSystem.create({ backend: 'mail:europe', name: 'outbox', operations: {} }))).toBe('mail:europe');
  });

  it('is unknown for a view of state', () => {
    expect(backendOf(Systems.SqlDatabase.create({ name: 'db:orders', tables: {} }))).toBeUndefined();
  });
});

// A response built on a declared base, by touches.
describe('a base response and its touches', () => {
  interface Profile {
    readonly email: string;
    readonly roles: readonly string[];
    readonly address: { readonly id: string; readonly country: string };
  }

  const CUSTOMER_PROFILE: Profile = { email: 'alice@demo-shop.test', roles: ['customer'], address: { id: 'a1', country: 'FR' } };

  const identity = (driver: WiremockDriver) =>
    createOperations({ name: 'identity' }, driver, {
      myProfile: Operation.query({ description: 'The profile of the signed-in customer', match: { method: 'GET', path: '/customers/me' }, response: CUSTOMER_PROFILE }),
      customerById: Operation.query({ description: 'A customer', match: { method: 'GET', path: '/customers/:customerId' }, response: CUSTOMER_PROFILE }),
      legacy: Operation.query({ description: 'Without base', match: { method: 'GET', path: '/legacy' } }),
    });

  const servedBody = (stub: { body: unknown } | undefined): unknown => (stub?.body as { response: { jsonBody?: unknown } }).response.jsonBody;

  it('serves the base on a success given no body', async () => {
    const { driver, posted } = fakeWiremock();

    await identity(driver).myProfile.succeedsWith(200);

    expect(servedBody(posted[0])).toEqual(CUSTOMER_PROFILE);
  });

  it('merges a touch onto the base the first time, then onto what the touches before placed', async () => {
    const { driver, updated } = fakeWiremock();
    const { myProfile } = identity(driver);

    await myProfile.merges(200, { roles: ['support'] });
    await myProfile.merges(200, { address: { country: 'ES' } });

    expect(servedBody(updated[0])).toEqual({ email: 'alice@demo-shop.test', roles: ['support'], address: { id: 'a1', country: 'ES' } });
  });

  it('gives prev the base the first time, typed by it', async () => {
    const { driver, posted } = fakeWiremock();
    const { myProfile } = identity(driver);

    await myProfile.succeedsWith(200, (prev) => {
      expectTypeOf(prev).toEqualTypeOf<Profile>();
      return { ...prev, roles: [...prev.roles, 'support'] };
    });

    expect(servedBody(posted[0])).toMatchObject({ roles: ['customer', 'support'] });
  });

  it('merges per resource, a where naming the resource as on succeeds', async () => {
    const { driver, posted } = fakeWiremock();
    const { customerById } = identity(driver);

    await customerById.whenParams({ customerId: 'u1' }).merges(200, { email: 'chloe@demo-shop.test' });
    await customerById.whenParams({ customerId: 'u2' }).merges(200, { email: 'bob@demo-shop.test' });

    expect(posted.map(servedBody)).toEqual([
      { ...CUSTOMER_PROFILE, email: 'chloe@demo-shop.test' },
      { ...CUSTOMER_PROFILE, email: 'bob@demo-shop.test' },
    ]);
  });

  it('merges after whenBody, on the response placed for that request body', async () => {
    const { driver, posted } = fakeWiremock();
    const byBody = identity(driver).myProfile.whenBody.equals({ token: 't1' });

    await byBody.merges(200, { roles: ['support'] });
    await byBody.merges(200, { address: { country: 'ES' } });

    expect(servedBody(posted[1])).toEqual({ ...CUSTOMER_PROFILE, roles: ['support'], address: { id: 'a1', country: 'ES' } });
  });

  it('never lets a touch change the base the next scenario starts from', async () => {
    const { driver } = fakeWiremock();

    await identity(driver).myProfile.succeedsWith(200, (prev) => {
      (prev.address as { country: string }).country = 'ES';
      return prev;
    });

    expect(CUSTOMER_PROFILE.address.country).toBe('FR');
  });

  it('refuses at compile time a touch on a field the response does not have', () => {
    const { driver } = fakeWiremock();

    // @ts-expect-error — a typo would merge a field no consumer reads.
    void identity(driver).myProfile.merges(200, { rolse: ['support'] });
  });

  it('keeps an operation without base as it was: an empty success, prev unknown and undefined the first time', async () => {
    const { driver, posted } = fakeWiremock();
    const { legacy } = identity(driver);
    let first: unknown = 'unset';

    await legacy.succeedsWith(200);
    await legacy.succeedsWith(200, (prev) => {
      expectTypeOf(prev).toEqualTypeOf<unknown>();
      first = prev;
      return { ok: true };
    });

    expect(servedBody(posted[0])).toBeUndefined();
    expect(first).toBeUndefined();
  });
});

// A whole external API down in one word.
describe('a whole external API down', () => {
  afterEach(() => forgetDrivers());

  const declaredInventory = () =>
    ExternalApiSystem.create({
      name: 'inventory',
      operations: {
        readStock: Operation.query({ description: 'Read the stock of a product', match: { method: 'GET', path: '/stock/:sku' } }),
        countStock: Operation.query({ description: 'Count the stock of several products', match: { method: 'POST', path: '/stock/counts' } }),
        reserveStock: Operation.command({ description: 'Reserve stock', match: { method: 'PUT', path: '/stock/:sku' } }),
      },
    });

  const placed = (posted: { body: unknown }[]) =>
    posted.map(({ body }) => {
      const mapping = body as { request: { method: string; urlPathPattern?: string; urlPath?: string }; response: { status: number } };
      return [mapping.request.method, mapping.response.status];
    });

  it('answers 503 on every operation its declaration lists, queries and commands alike', async () => {
    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });

    await declaredInventory().unavailable();

    expect(placed(posted)).toEqual([['GET', 503], ['POST', 503], ['PUT', 503]]);
  });

  it('answers the given error and body on every operation', async () => {
    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });

    await declaredInventory().failsWith(500, { error: 'boom' });

    expect(posted.map(({ body }) => (body as { response: { status: number; jsonBody: unknown } }).response)).toEqual([
      expect.objectContaining({ status: 500, jsonBody: { error: 'boom' } }),
      expect.objectContaining({ status: 500, jsonBody: { error: 'boom' } }),
      expect.objectContaining({ status: 500, jsonBody: { error: 'boom' } }),
    ]);
  });

  // An error replaces the response placed before for the same resource.
  it('replaces a success placed before on an operation, as an error on the operation does', async () => {
    const { driver, posted, deleted } = fakeWiremock();
    useDrivers({ http: driver });
    const inventory = declaredInventory();

    await inventory.countStock.succeedsWith(200, { results: [] });
    await inventory.unavailable();

    expect(deleted).toEqual(['/__admin/mappings/id-1']);
    const again = posted.slice(1).map(({ body }) => body as { id?: string; response: { status: number } });
    expect(again.find(({ id }) => id === 'id-1')?.response.status).toBe(503);
  });

  it('does not note its operations as stubs the act must call', async () => {
    forgetStubbedQueries();
    const { driver } = fakeWiremock();
    useDrivers({ http: driver });

    await declaredInventory().unavailable();

    expect(stubbedQueries()).toEqual([]);
    expect(stubbedCommands()).toEqual([]);
  });

  // d27: the run tells which operations of an API down the act met.
  it('notes each of its operations as an outage, with the system it belongs to', async () => {
    forgetStubbedQueries();
    const { driver } = fakeWiremock();
    useDrivers({ http: driver });
    const inventory = declaredInventory();

    await inventory.unavailable();

    expect(outageStubs().map((outage) => [outage.operation.name, outage.system])).toEqual([
      ['inventory:readStock', 'inventory'],
      ['inventory:countStock', 'inventory'],
      ['inventory:reserveStock', 'inventory'],
    ]);
    expect(outageStubs().map((outage) => outage.operation)).toEqual([inventory.readStock, inventory.countStock, inventory.reserveStock]);
  });

  it('forgets its outages before the next scenario', async () => {
    const { driver } = fakeWiremock();
    useDrivers({ http: driver });
    await declaredInventory().unavailable();

    forgetStubbedQueries();

    expect(outageStubs()).toEqual([]);
  });
});

// d27: an operation down on its own is an outage too, never a stub the act forgot to call.
describe('an operation put down on its own', () => {
  afterEach(() => forgetDrivers());

  const declaredInventory = () =>
    ExternalApiSystem.create({
      name: 'inventory',
      operations: {
        readStock: Operation.query({ description: 'Read the stock of a product', match: { method: 'GET', path: '/stock/:sku' } }),
        reserveStock: Operation.command({ description: 'Reserve stock', match: { method: 'PUT', path: '/stock/:sku' } }),
      },
    });
  const noted = () => outageStubs().map((outage) => [outage.operation.name, outage.system, outage.kind, outage.whole]);

  beforeEach(() => {
    forgetStubbedQueries();
    useDrivers({ http: fakeWiremock().driver });
  });

  it('is noted as an outage of its system, alone, when unavailable or failing with a 5xx', async () => {
    const inventory = declaredInventory();

    await inventory.readStock.unavailable();
    await inventory.reserveStock.whenParams({ sku: 'mug' }).failsWith(500);

    expect(noted()).toEqual([
      ['inventory:readStock', 'inventory', 'query', false],
      ['inventory:reserveStock', 'inventory', 'command', false],
    ]);
    expect([...stubbedQueries(), ...stubbedCommands()]).toEqual([]);
  });

  it('is noted as an outage too when put down for one request body only', async () => {
    const inventory = declaredInventory();

    await inventory.reserveStock.whenBody.equals({ sku: 'mug' }).unavailable();
    await inventory.readStock.whenBody.equals({ sku: 'mug' }).succeedsWith(200);

    expect(noted()).toEqual([['inventory:reserveStock', 'inventory', 'command', false]]);
    expect(stubbedQueries()).toEqual([inventory.readStock]);
    expect(stubbedCommands()).toEqual([]);
  });

  // The run tells an outage met only by a call it served: the mock server's own rule, never the route alone.
  it('serves only the requests of the params it was put down for', async () => {
    const inventory = declaredInventory();

    await inventory.readStock.whenParams({ sku: 'mug' }).unavailable();

    const [outage] = outageStubs();
    expect(outage?.serves?.(recordedRequest({ url: '/stock/mug', method: 'GET', bodyText: '' }))).toBe(true);
    expect(outage?.serves?.(recordedRequest({ url: '/stock/lamp', method: 'GET', bodyText: '' }))).toBe(false);
  });

  it('serves only the requests of the body it was put down for', async () => {
    const inventory = declaredInventory();

    await inventory.reserveStock.whenBody.equals({ sku: 'mug' }).unavailable();

    const [outage] = outageStubs();
    expect(outage?.serves?.(recordedRequest({ url: '/stock/mug', method: 'PUT', bodyText: '{"sku":"mug"}' }))).toBe(true);
    expect(outage?.serves?.(recordedRequest({ url: '/stock/mug', method: 'PUT', bodyText: '{"sku":"lamp"}' }))).toBe(false);
  });

  // The mock placed for a body requires the declared headers too: so does the outage.
  it('serves a request of its body only under the declared headers, as the mock placed for the body does', async () => {
    const guarded = ExternalApiSystem.create({
      name: 'inventory',
      operations: { reserveStock: Operation.command({ description: 'Reserve stock', match: { method: 'PUT', path: '/stock/:sku', headers: { 'x-shop': 'demo' } } }) },
    });

    await guarded.reserveStock.whenBody.equals({ sku: 'mug' }).unavailable();

    const call = { url: '/stock/mug', method: 'PUT', bodyText: '{"sku":"mug"}' };
    expect(outageStubs()[0]?.serves?.(recordedRequest({ ...call, headers: { 'x-shop': 'demo' } }))).toBe(true);
    expect(outageStubs()[0]?.serves?.(recordedRequest(call))).toBe(false);
  });

  // `stubName` sorts the params: the same params in another order place the same mock, so the same outage.
  it('is one outage for the same params given in another order', async () => {
    const declared = ExternalApiSystem.create({
      name: 'inventory',
      operations: { readStock: Operation.query({ description: 'Read the stock', match: { method: 'GET', path: '/stock/:sku/:store' } }) },
    });

    await declared.readStock.whenParams({ sku: 'mug', store: 'lyon' }).unavailable();
    await declared.readStock.whenParams({ store: 'lyon', sku: 'mug' }).unavailable();

    expect(outageStubs()).toHaveLength(1);
  });

  it('is noted once for each set of params, the same operation put down twice', async () => {
    const inventory = declaredInventory();

    await inventory.readStock.whenParams({ sku: 'mug' }).unavailable();
    await inventory.readStock.whenParams({ sku: 'lamp' }).unavailable();
    await inventory.readStock.whenParams({ sku: 'lamp' }).unavailable();

    expect(noted()).toEqual([
      ['inventory:readStock', 'inventory', 'query', false],
      ['inventory:readStock', 'inventory', 'query', false],
    ]);
  });

  it('stays a stub when it answers a business refusal', async () => {
    const inventory = declaredInventory();

    await inventory.readStock.unknownResource();
    await inventory.reserveStock.failsWith(409);

    expect(noted()).toEqual([]);
    expect(stubbedQueries()).toEqual([inventory.readStock]);
    expect(stubbedCommands()).toEqual([inventory.reserveStock]);
  });

  it('is noted whole once its whole system goes down after it', async () => {
    const inventory = declaredInventory();

    await inventory.readStock.unavailable();
    await inventory.unavailable();

    expect(noted()).toEqual([
      ['inventory:readStock', 'inventory', 'query', true],
      ['inventory:reserveStock', 'inventory', 'command', true],
    ]);
  });
});

// d27: a mail box goes down in one word, as an external API does, so the lib places the failure and the run sees it met.
describe('a whole mail box down', () => {
  afterEach(() => forgetDrivers());

  const declaredOutbox = () =>
    MailboxSystem.with({
      name: 'mail:outbox',
      operations: {
        welcome: Operation.command({ description: 'Send the welcome mail', match: { method: 'POST', path: '/mails', body: { matches: [{ template: 1 }] } } }),
        receipt: Operation.command({ description: 'Send the receipt', match: { method: 'POST', path: '/mails', body: { matches: [{ template: 2 }] } } }),
      },
    }).create();

  it('answers 503 on every send its declaration lists, and notes each as an outage', async () => {
    forgetStubbedQueries();
    const { driver, posted } = fakeWiremock();
    useDrivers({ http: driver });

    await declaredOutbox().unavailable();

    expect(posted.map(({ body }) => (body as { response: { status: number } }).response.status)).toEqual([503, 503]);
    expect(outageStubs().map((outage) => outage.operation.name)).toEqual(['mail:outbox:welcome', 'mail:outbox:receipt']);
  });
});

describe('a read recognised by the body its match names', () => {
  const readOrders = Operation.query({
    description: 'Read the orders',
    match: { method: 'POST', path: '/graphql', body: { matches: [{ operationName: 'Orders' }] } },
  });
  const cancelOrder = Operation.command({
    description: 'Cancel an order',
    match: { method: 'POST', path: '/graphql', body: { matches: [{ operationName: 'CancelOrder' }] } },
  });
  const asking = (operationName: string) => recordedRequest({ url: '/graphql', method: 'POST', bodyText: JSON.stringify({ operationName }) });

  async function deltaAfter(calls: ReturnType<typeof asking>[]) {
    const received: ReturnType<typeof asking>[] = [];
    useDrivers({ http: fakeWiremock(received).driver });
    const shop = ExternalApiSystem.create({ name: 'shop', operations: { readOrders, cancelOrder } });
    const [mark, readMark] = await Promise.all([shop.mark(), shop.readOrders.mark()]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push(...calls);
    return { shop, delta: await shop.since(mark), read: await shop.readOrders.since(readMark) };
  }

  it('counts its own calls only', async () => {
    const { read } = await deltaAfter([asking('Invoices')]);

    expect(countOf(read)).toBe(0);
  });

  it('notes the calls that reached the route with another body', async () => {
    const { shop } = await deltaAfter([asking('Invoices')]);

    expect(await shop.readOrders.nearMissesNote()).toMatch(/1 call\(s\) reached the route without matching the expected body[\s\S]*Invoices/);
  });

  it('is not an undeclared call of the system', async () => {
    const { delta } = await deltaAfter([asking('Orders')]);

    expect(delta.byLeaf['shop:undeclared']).toEqual([]);
  });

  it('keeps an unknown call undeclared beside a read of the route that names no body', async () => {
    const anyQuery = Operation.query({ description: 'Ask the graph', match: { method: 'POST', path: '/graphql' } });
    const received: ReturnType<typeof asking>[] = [];
    useDrivers({ http: fakeWiremock(received).driver });
    const shop = ExternalApiSystem.create({ name: 'shop', operations: { anyQuery, cancelOrder } });
    const mark = await shop.mark();
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push(asking('CancelOrdr'));

    expect((await shop.since(mark)).byLeaf['shop:undeclared']).toHaveLength(1);
  });
});

describe('a call recognised by its body, whatever type it announces, as the mock serves it', () => {
  const match = { method: 'POST' as const, path: '/graphql', body: { matches: [{ operationName: 'Orders' }] } };
  const readOrders = Operation.query({ description: 'Read the orders', match });
  const sendOrders = Operation.command({ description: 'Send the orders', match });
  const sent = (bodyText: string) => recordedRequest({ url: '/graphql', method: 'POST', bodyText, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } });

  async function countsAfter(bodyText: string) {
    const received: ReturnType<typeof sent>[] = [];
    useDrivers({ http: fakeWiremock(received).driver });
    const shop = ExternalApiSystem.create({ name: 'shop', operations: { readOrders, sendOrders } });
    const [readMark, sendMark] = await Promise.all([shop.readOrders.mark(), shop.sendOrders.mark()]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push(sent(bodyText));
    return [countOf(await shop.readOrders.since(readMark)), countOf(await shop.sendOrders.since(sendMark))];
  }

  it('reads JSON announced as plain text', async () => {
    expect(await countsAfter('{"operationName":"Orders"}')).toEqual([1, 1]);
  });

  it('recognises nothing in a text that is not JSON, without failing', async () => {
    expect(await countsAfter('PING')).toEqual([0, 0]);
  });

  it('recognises any body by a filter that names no value', async () => {
    const anyBody = Operation.command({ description: 'Send anything', match: { method: 'POST', path: '/graphql', body: { matches: [] } } });
    const received: ReturnType<typeof sent>[] = [];
    useDrivers({ http: fakeWiremock(received).driver });
    const shop = ExternalApiSystem.create({ name: 'shop', operations: { anyBody } });
    const mark = await shop.anyBody.mark();
    await new Promise((resolve) => setTimeout(resolve, 0));
    received.push(sent('PING'));

    expect(countOf(await shop.anyBody.since(mark))).toBe(1);
  });
});
