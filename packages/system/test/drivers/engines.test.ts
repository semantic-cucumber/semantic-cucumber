import { engineOf } from '../../src/internal';
import { afterEach, describe, expect, it } from 'vitest';
import { engineFor } from '../../src/drivers/engines';
import { Adapters } from '../../src/adapters';
import { back } from '../../src/drivers/back';
import { forgetDrivers } from '../../src/drivers/driver-registry';
import { sqlDriver } from '../../src/drivers/driver-registry';
import { mysqlDialect } from '../../src/sql/clients/sql-dialect';
import type { SqlClient } from '../../src/sql/clients/sql-client';

afterEach(() => {
  forgetDrivers();
});

const inMemory: SqlClient = { query: async () => [], close: async () => undefined };

const sqlite = Adapters.sqlEngine({
  name: 'sqlite',
  schemes: ['sqlite'],
  dialect: { ...mysqlDialect, engine: 'sqlite', fingerprint: undefined },
  client: () => inMemory,
});

describe('Engines', () => {
  it('knows the built-in engines by the scheme of their URL', () => {
    expect(engineOf('mysql://u:p@h:3306/d').name).toBe('mysql');
    expect(engineOf('postgresql://u:p@h:5432/d').name).toBe('postgres');
    expect(engineOf('mongodb+srv://cluster/d').model).toBe('document');
    expect(engineOf('rediss://h:6379').model).toBe('cache');
    expect(engineOf('kafka://h:9092').name).toBe('kafka');
    expect(engineOf('AMQP://h:5672').name).toBe('rabbitmq');
  });

  it('lists the known schemes for an unknown one, and never echoes the URL, which may carry a password', () => {
    const unknown = () => engineOf('sqlite://user:secret@localhost/shop');

    expect(unknown).toThrow(/No engine for "sqlite:\/\/" URLs\. Known: mysql:\/\/, .*back\(\{ extraEngines/);
    expect(unknown).not.toThrow(/secret/);
  });

  it('takes an engine of the project listed in back()', () => {
    back({ extraEngines: [sqlite] }).withDatabase({ url: 'sqlite:///tmp/shop.db' }).activate();

    expect(sqlDriver().engine).toBe('sqlite');
  });

  it('serves every declaration that follows, caches and buses included', () => {
    const asked: string[] = [];
    const cache = Adapters.cacheEngine({ name: 'memory', schemes: ['memory'], client: (url) => (asked.push(url), {} as Adapters.CacheClient) });
    const bus = Adapters.busEngine({ name: 'queue', schemes: ['queue'], client: (config) => (asked.push(config.url), {} as Adapters.BusClient) });

    back({ extraEngines: [cache, bus] }).withCache({ url: 'memory://carts' }).withBus({ url: 'queue://events' });

    expect(asked).toEqual(['memory://carts', 'queue://events']);
  });

  it('keeps the engines of one back() from the next', () => {
    back({ extraEngines: [sqlite] });

    expect(() => back().withDatabase({ url: 'sqlite:///tmp/shop.db' })).toThrow(/No engine/);
  });

  it('chooses a built-in engine by the URL beside the extra ones, so that a stack switches by its URL alone', () => {
    back({ extraEngines: [sqlite] }).withDatabase({ url: 'mysql://u:p@h:3306/d' }).activate();

    expect(sqlDriver().engine).toBe('mysql');
  });

  it('accepts schemes written with their colon or slashes', () => {
    expect(engineOf('sqlite:///tmp/shop.db', [Adapters.sqlEngine({ ...sqlite, schemes: ['SQLite://'] })]).name).toBe('sqlite');
  });

  // Taking mysql:// over in silence would change what an infra observes without a line changing.
  it('refuses in back() a scheme that already names a built-in engine, before any URL asks for it', () => {
    const taking = Adapters.sqlEngine({ ...sqlite, schemes: ['mysql'] });

    expect(() => back({ extraEngines: [taking] })).toThrow(/"mysql:\/\/" already names the engine "mysql": "sqlite" cannot take it/);
  });

  it('refuses two extra engines naming one scheme', () => {
    const other = Adapters.sqlEngine({ ...sqlite, name: 'libsql' });

    expect(() => engineOf('sqlite:///tmp/shop.db', [sqlite, other])).toThrow(/"sqlite:\/\/" already names the engine "sqlite": "libsql" cannot take it/);
  });

  it('accepts the same engine listed twice, as two lists put together would', () => {
    expect(engineOf('sqlite:///tmp/shop.db', [sqlite, sqlite]).name).toBe('sqlite');
  });
});

describe('engineFor', () => {
  it('says where a URL of another model goes', () => {
    expect(() => engineFor('redis://h:6379', ['sql', 'document'], 'withDatabase')).toThrow(
      /A redis:\/\/ URL names a cache \(redis\), which withDatabase does not take\. Declare it with back\(\)\.withCache\(\{ url \}\)/,
    );
    expect(() => back().withCache({ url: 'mysql://u:p@h:3306/d' })).toThrow(/names a SQL database \(mysql\).*withDatabase/);
    expect(() => back().withBus({ url: 'mongodb://h/d' })).toThrow(/names a document database.*withDatabase/);
  });
});
