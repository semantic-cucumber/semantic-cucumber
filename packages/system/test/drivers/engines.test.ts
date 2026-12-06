import { afterEach, describe, expect, it } from 'vitest';
import { Engines, engineFor } from '../../src/drivers/engines';
import { back } from '../../src/drivers/back';
import { Drivers } from '../../src/drivers/drivers';
import { sqlDriver } from '../../src/drivers/driver-registry';
import { mysqlDialect } from '../../src/sql/clients/sql-dialect';
import type { SqlClient } from '../../src/sql/clients/sql-client';

afterEach(() => {
  Engines.forget();
  Drivers.forget();
});

const inMemory: SqlClient = { query: async () => [], close: async () => undefined };

const sqlite = Engines.sql({
  name: 'sqlite',
  schemes: ['sqlite'],
  dialect: { ...mysqlDialect, engine: 'sqlite', fingerprint: undefined },
  client: () => inMemory,
});

describe('Engines', () => {
  it('knows the built-in engines by the scheme of their URL', () => {
    expect(Engines.of('mysql://u:p@h:3306/d').name).toBe('mysql');
    expect(Engines.of('postgresql://u:p@h:5432/d').name).toBe('postgres');
    expect(Engines.of('mongodb+srv://cluster/d').model).toBe('document');
    expect(Engines.of('rediss://h:6379').model).toBe('cache');
    expect(Engines.of('kafka://h:9092').name).toBe('kafka');
    expect(Engines.of('AMQP://h:5672').name).toBe('rabbitmq');
  });

  it('lists the known schemes for an unknown one, and never echoes the URL, which may carry a password', () => {
    const unknown = () => Engines.of('sqlite://user:secret@localhost/shop');

    expect(unknown).toThrow(/No engine for "sqlite:\/\/" URLs\. Known: mysql:\/\/, .*Engines\.register/);
    expect(unknown).not.toThrow(/secret/);
  });

  it('makes a registered engine available to the infra, by its URL alone', () => {
    Engines.register(sqlite);

    back().withDatabase({ url: 'sqlite:///tmp/shop.db' }).activate();

    expect(sqlDriver().engine).toBe('sqlite');
  });

  it('accepts schemes written with their colon or slashes', () => {
    Engines.register(Engines.sql({ ...sqlite, schemes: ['SQLite://'] }));

    expect(Engines.of('sqlite:///tmp/shop.db').name).toBe('sqlite');
  });

  // Taking mysql:// over in silence would change what an infra observes without a line changing.
  it('refuses a scheme that already names another engine', () => {
    expect(() => Engines.register(Engines.sql({ ...sqlite, schemes: ['mysql'] }))).toThrow(
      /"mysql:\/\/" already names the engine "mysql": "sqlite" cannot take it/,
    );
  });

  it('accepts the same engine registered twice, as two imports of a module would', () => {
    Engines.register(sqlite);

    expect(() => Engines.register(sqlite)).not.toThrow();
  });

  it('forgets the registered engines, back to the built-in ones', () => {
    Engines.register(sqlite);
    Engines.forget();

    expect(() => Engines.of('sqlite:///tmp/shop.db')).toThrow(/No engine/);
    expect(Engines.list().map((engine) => engine.name)).toEqual(['mysql', 'postgres', 'mongo', 'redis', 'kafka', 'rabbitmq']);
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
