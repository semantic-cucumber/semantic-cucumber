import { beforeAll, describe, expect, it } from 'vitest';
import { Engines, type BusEngine, type CacheEngine, type DocumentEngine, type SqlEngine } from '../../src/drivers/engines';
import { busEngineContract } from '../../src/contracts/bus.contract';
import { cacheEngineContract } from '../../src/contracts/cache.contract';
import { documentEngineContract } from '../../src/contracts/document.contract';
import { sqlEngineContract } from '../../src/contracts/sql.contract';
import { SqlDriver } from '../../src/sql/sql.driver';

/**
 * The built-in engines against the contracts a third-party engine must pass: a contract that a
 * built-in engine fails would prove nothing about the others. Each engine plays when its URL is
 * given — the bench of apps/demo-shop serves them (see its README), Mongo aside.
 */
const urls = {
  mysql: process.env['CONTRACT_MYSQL_URL'],
  postgres: process.env['CONTRACT_POSTGRES_URL'],
  mongo: process.env['CONTRACT_MONGO_URL'],
  redis: process.env['CONTRACT_REDIS_URL'],
  kafka: process.env['CONTRACT_KAFKA_URL'],
  rabbitmq: process.env['CONTRACT_AMQP_URL'],
};

const engine = <E>(url: string | undefined): E => Engines.of(url ?? 'unknown://') as E;

const CONTRACT_TABLE_DDL: Readonly<Record<string, string>> = {
  mysql: 'CREATE TABLE IF NOT EXISTS contract_rows (id INT PRIMARY KEY, label VARCHAR(50), payload JSON, moment DATETIME)',
  postgres: 'CREATE TABLE IF NOT EXISTS contract_rows (id INTEGER PRIMARY KEY, label TEXT, payload JSONB, moment TIMESTAMP)',
};

const OTHER_BASE_DDL: Readonly<Record<'mysql' | 'postgres', readonly [string, string]>> = {
  mysql: ['CREATE DATABASE IF NOT EXISTS contract_other', 'CREATE TABLE IF NOT EXISTS contract_other.stock (sku VARCHAR(20) PRIMARY KEY, quantity INT)'],
  postgres: ['CREATE SCHEMA IF NOT EXISTS contract_other', 'CREATE TABLE IF NOT EXISTS contract_other.stock (sku TEXT PRIMARY KEY, quantity INTEGER)'],
};

for (const name of ['mysql', 'postgres'] as const) {
  describe.skipIf(urls[name] === undefined)(`the ${name} engine against the SQL contract`, () => {
    beforeAll(async () => {
      const sql = engine<SqlEngine>(urls[name]);
      const driver = new SqlDriver(sql.client(urls[name] as string), sql.dialect);
      await driver.sql(CONTRACT_TABLE_DDL[name] as string);
      await driver.close();
    });
    for (const check of urls[name] === undefined ? [] : sqlEngineContract({ engine: engine<SqlEngine>(urls[name]), url: urls[name] as string })) {
      it(check.name, () => check.run());
    }

    it('names the primary key of a table of another base, which a run watches by its qualified name', async () => {
      const sql = engine<SqlEngine>(urls[name]);
      const driver = new SqlDriver(sql.client(urls[name] as string), sql.dialect);
      try {
        await driver.sql(OTHER_BASE_DDL[name][0] as string);
        await driver.sql(OTHER_BASE_DDL[name][1] as string);

        expect(await driver.primaryKey('contract_other.stock')).toEqual(['sku']);
      } finally {
        await driver.close();
      }
    });
  });
}

describe.skipIf(urls.mongo === undefined)('the mongo engine against the document contract', () => {
  for (const check of urls.mongo === undefined ? [] : documentEngineContract({ engine: engine<DocumentEngine>(urls.mongo), url: urls.mongo })) {
    it(check.name, () => check.run());
  }
});

describe.skipIf(urls.redis === undefined)('the redis engine against the cache contract', () => {
  for (const check of urls.redis === undefined ? [] : cacheEngineContract({ engine: engine<CacheEngine>(urls.redis), url: urls.redis })) {
    it(check.name, () => check.run());
  }
});

for (const name of ['kafka', 'rabbitmq'] as const) {
  describe.skipIf(urls[name] === undefined)(`the ${name} engine against the bus contract`, () => {
    const config = { url: urls[name] as string, exchange: 'amq.topic' };
    for (const check of urls[name] === undefined ? [] : busEngineContract({ engine: engine<BusEngine>(urls[name]), config, timeoutMs: 20_000 })) {
      it(check.name, () => check.run(), 90_000);
    }
  });
}
