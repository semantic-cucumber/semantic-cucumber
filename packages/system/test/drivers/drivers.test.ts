import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageBusDriver } from '../../src/bus/message-bus.driver';
import { DocumentDriver } from '../../src/document/document.driver';
import { type MongoCollection } from '../../src/document/mongo-client';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { SqlDriver } from '../../src/sql/sql.driver';
import { Adapters } from '../../src/adapters';
import { Drivers, useDrivers } from '../../src/internal';
import { documentDriver, httpDriver, busDriver, sqlDriver, forgetDrivers } from '../../src/internal';

// Factories plug nothing in: each test that calls `use` must start from an empty registry, or a driver leaks into
// the next one.
afterEach(() => {
  forgetDrivers();
  vi.unstubAllGlobals();
});

/** A cache that holds one key, read through the port. */
function cacheHolding(key: string, value: string): Adapters.CacheClient {
  return {
    scan: async () => ({ cursor: '0', keys: [key] }),
    type: async () => 'string',
    get: async () => value,
    hGetAll: async () => ({}),
    lRange: async () => [],
    sMembers: async () => [],
    zRange: async () => [],
    set: async () => undefined,
    hSet: async () => undefined,
    pExpire: async () => undefined,
    del: async () => undefined,
    close: async () => undefined,
  };
}

/** The folders of a project's static mocks, in a directory of its own. */
function mockFolders() {
  const root = mkdtempSync(join(tmpdir(), 'mock-baseline-'));
  const folders = { mappings: join(root, 'mappings'), files: join(root, 'files') };
  Object.values(folders).forEach((folder) => mkdirSync(folder));
  writeFileSync(join(folders.mappings, 'read-order.json'), '{"name":"read-order"}');
  writeFileSync(join(folders.files, 'order.json'), '{"orderId":"A-1"}');
  return { folders, remove: () => rmSync(root, { recursive: true }) };
}

/** The connection of a project that already opened it, closed by the project alone. */
function openConnection(products: readonly Record<string, unknown>[]) {
  const connection = {
    closed: false,
    collection: (name: string): MongoCollection => ({
      find: () => ({ toArray: async () => (name === 'products' ? [...products] : []) }),
      insertMany: async () => undefined,
      deleteMany: async () => undefined,
    }),
    close: async () => {
      connection.closed = true;
    },
  };
  return connection;
}

describe('the Drivers factories', () => {
  // Clients are lazy, so building connects nothing and loads no native driver.
  it('wiremock builds a WiremockDriver', () => {
    expect(Drivers.wiremock('http://localhost:9090')).toBeInstanceOf(WiremockDriver);
  });

  it('wiremock loads the static mocks of the folders it is given on the server at its address', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (address: string, request: { method: string; body?: string }) => {
      calls.push(`${request.method} ${address} ${request.body ?? ''}`.trim());
      return new Response('');
    });
    const { folders, remove } = mockFolders();

    try {
      await Drivers.wiremock('http://mocks:9090', { baseline: folders }).loadBaseline();
    } finally {
      remove();
    }

    expect(calls).toEqual([
      'DELETE http://mocks:9090/__admin/mappings',
      'PUT http://mocks:9090/__admin/files/order.json {"orderId":"A-1"}',
      'POST http://mocks:9090/__admin/mappings {"name":"read-order"}',
    ]);
  });

  it('wiremock loads each body file under the folder that holds it, as a mapping names it', async () => {
    const put: string[] = [];
    vi.stubGlobal('fetch', async (address: string, request: { method: string; body?: string }) => {
      if (request.method === 'PUT') put.push(`${address} ${request.body}`);
      return new Response('');
    });
    const { folders, remove } = mockFolders();
    for (const domain of ['orders', 'products']) {
      mkdirSync(join(folders.files, domain));
      writeFileSync(join(folders.files, domain, 'list.json'), `["${domain}"]`);
    }

    try {
      await Drivers.wiremock('http://mocks:9090', { baseline: folders }).loadBaseline();
    } finally {
      remove();
    }

    expect(put.sort()).toEqual([
      'http://mocks:9090/__admin/files/order.json {"orderId":"A-1"}',
      'http://mocks:9090/__admin/files/orders/list.json ["orders"]',
      'http://mocks:9090/__admin/files/products/list.json ["products"]',
    ]);
  });

  it('wiremock sends a body file byte for byte, as an image needs', async () => {
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);
    let sent: unknown;
    vi.stubGlobal('fetch', async (address: string, request: { body?: unknown }) => {
      if (address.endsWith('/logo.png')) sent = request.body;
      return new Response('');
    });
    const { folders, remove } = mockFolders();
    writeFileSync(join(folders.files, 'logo.png'), image);

    try {
      await Drivers.wiremock('http://mocks:9090', { baseline: folders }).loadBaseline();
    } finally {
      remove();
    }

    expect(sent).toEqual(image);
  });

  it('wiremock refuses a folder of mocks that does not exist, before it removes the mappings of the server', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (address: string) => {
      calls.push(address);
      return new Response('');
    });

    await expect(Drivers.wiremock('http://mocks:9090', { baseline: { mappings: '/nowhere/mappigns' } }).loadBaseline()).rejects.toThrow('/nowhere/mappigns');
    expect(calls).toEqual([]);
  });

  it('document reads the documents of the engine its URL names', async () => {
    const client: Adapters.DocumentClient = { engine: 'memory', find: async () => [{ sku: 'mug' }], insert: async () => undefined, deleteAll: async () => undefined, close: async () => undefined };
    const memory = Adapters.documentEngine({ name: 'memory', schemes: ['memory'], client: () => client });

    expect(await Drivers.document('memory://catalog', [memory]).rows('products')).toEqual([{ sku: 'mug' }]);
  });

  it('document builds a DocumentDriver on the engine its URL names', () => {
    expect(Drivers.document('mongodb://localhost:27017/test')).toBeInstanceOf(DocumentDriver);
  });

  it('bus builds a MessageBusDriver on the engine its URL names, prefix included', () => {
    expect(Drivers.bus({ url: 'kafka://localhost:9094', groupId: 'g', topicPrefix: 'shop' }).topicName('inventory')).toBe('shop.inventory');
    expect(Drivers.bus({ url: 'amqp://guest:guest@localhost:5672', exchange: 'shop' })).toBeInstanceOf(MessageBusDriver);
  });

  it('bus refuses a URL that names another model, and says where it goes', () => {
    expect(() => Drivers.bus({ url: 'redis://localhost:6379' })).toThrow(/names a cache \(redis\).*withCache/);
  });

  it('sql builds a SqlDriver on the engine its URL names', () => {
    expect(Drivers.sql('mysql://u:p@localhost:3306/d').engine).toBe('mysql');
    expect(Drivers.sql('postgres://u:p@localhost:5432/d').engine).toBe('postgres');
    expect(Drivers.sql('postgresql://u:p@localhost:5432/d')).toBeInstanceOf(SqlDriver);
  });

  it('sql sends a mongodb:// URL to the document driver', () => {
    expect(() => Drivers.sql('mongodb://localhost:27017/d')).toThrow(/names a document database \(mongo\), which withDatabase does not take/);
  });

  it('cache reads the keys of the engine its URL names', async () => {
    const memory = Adapters.cacheEngine({ name: 'memory', schemes: ['memory'], client: () => cacheHolding('cart:alice', 'mug') });

    expect(await Drivers.cache('memory://carts', [memory]).entries('cart:*')).toEqual([{ key: 'cart:alice', value: 'mug' }]);
  });

  it('cache refuses a URL that names another model, and says where it goes', () => {
    expect(() => Drivers.cache('mysql://u:p@localhost:3306/d')).toThrow(/names a SQL database \(mysql\), which withCache does not take.*withDatabase/);
  });

  it('mongo reads through the connection the project opened, and leaves it open', async () => {
    const connection = openConnection([{ sku: 'mug' }]);
    const driver = Drivers.mongo(connection);

    expect(await driver.rows('products')).toEqual([{ sku: 'mug' }]);

    await driver.close();
    expect(connection.closed).toBe(false);
  });

  it('browserApi answers a call of the page through the interception it is given', async () => {
    const page: { asks?: Parameters<Adapters.BrowserNetwork['route']>[0] } = {};
    const network: Adapters.BrowserNetwork = {
      route: async (handle) => {
        page.asks = handle;
      },
      routeWebSocket: () => ({ send: async () => undefined, onMessage: () => undefined }),
    };

    await Drivers.browserApi(network).stub({ name: 'listProducts', match: { method: 'GET', path: '/api/products' }, response: { status: 200, body: [{ sku: 'mug' }] } });

    expect(page.asks?.({ method: 'GET', url: 'http://localhost:4300/api/products', headers: {}, body: '' })).toEqual({
      status: 200,
      body: '[{"sku":"mug"}]',
      contentType: 'application/json',
    });
  });
});

describe('useDrivers / forgetDrivers', () => {
  // `useDrivers` is the only channel through which a system finds its driver, by family.
  it('plugs in a driver the system finds by its family', () => {
    const http = Drivers.wiremock('http://localhost:9090');
    useDrivers({ http });

    expect(httpDriver()).toBe(http);
  });

  it('plugs in several families at once', () => {
    const mongo = Drivers.document('mongodb://localhost:27017/test');
    const bus = Drivers.bus({ url: 'kafka://localhost:9094' });
    useDrivers({ document: { default: mongo }, bus: { default: bus } });

    expect(documentDriver()).toBe(mongo);
    expect(busDriver()).toBe(bus);
  });

  it('forget drops the plugged drivers', () => {
    useDrivers({ sql: { default: Drivers.sql('mysql://u:p@h:3306/d') } });
    forgetDrivers();

    expect(() => sqlDriver()).toThrow(/No database/);
  });
});

describe('the Drivers namespace', () => {
  it('no longer lets a corpus register drivers: that is the infra’s job', () => {
    expect('use' in Drivers).toBe(false);
  });
});
