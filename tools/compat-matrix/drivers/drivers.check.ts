import { engineOf } from '@semantic-cucumber/system/internal';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Server as SocketIoServer } from 'socket.io';

import { back, Systems } from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';
// The push contract played, and the drivers forgotten, the way the library does it, through its internal entry: the
// node10 resolution cannot see that entry, so no driver cell may use it.
import { closeDrivers, forgetDrivers, pushDriver } from '@semantic-cucumber/system/internal';

/**
 * Copied into a driver cell of the compatibility matrix, and run there by the cell's own loader: the
 * built-in engines against their contracts, through the library as installed, each client loaded the way
 * this project loads it. Written to load as CommonJS as well as ESM: no top-level await, no import.meta.
 */

const MARK = 'DRIVER_VERDICT ';
const CASE_TIMEOUT_MS = 60_000;

const urls = {
  mysql: 'mysql://root:compat@localhost:3317/compat',
  postgres: 'postgres://compat:compat@localhost:5443/compat',
  mongo: 'mongodb://localhost:27027/compat',
  redis: 'redis://localhost:6390',
  kafka: 'kafka://localhost:9105',
  rabbitmq: 'amqp://compat:compat@localhost:5683',
} as const;

// The contract's table, in each engine's own DDL: the guide leaves it to the engine's author.
const contractTable = {
  mysql: 'CREATE TABLE IF NOT EXISTS contract_rows (id INT PRIMARY KEY, label VARCHAR(50), payload JSON, moment DATETIME)',
  postgres: 'CREATE TABLE IF NOT EXISTS contract_rows (id INTEGER PRIMARY KEY, label TEXT, payload JSONB, moment TIMESTAMP)',
} as const;

interface EngineVerdict {
  readonly engine: string;
  readonly passed: number;
  readonly failures: readonly string[];
}

function withTimeout(work: Promise<void>, name: string): Promise<void> {
  return Promise.race([
    work,
    new Promise<void>((_, reject) => setTimeout(() => reject(new Error(`${name}: no answer within ${CASE_TIMEOUT_MS} ms`)), CASE_TIMEOUT_MS).unref()),
  ]);
}

async function play(engine: string, cases: () => Promise<readonly Adapters.ContractCase[]>): Promise<EngineVerdict> {
  const failures: string[] = [];
  let passed = 0;
  // Said before each case: a process that exits mid-way, a promise left hanging with nothing to keep Node up,
  // shows where it stopped.
  process.stderr.write(`… ${engine}\n`);
  try {
    for (const check of await cases()) {
      process.stderr.write(`  ${check.name}\n`);
      try {
        await withTimeout(check.run(), check.name);
        passed += 1;
      } catch (error) {
        failures.push(`${check.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    failures.push(`could not start: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { engine, passed, failures };
}

async function sqlCases(name: 'mysql' | 'postgres'): Promise<readonly Adapters.ContractCase[]> {
  const engine = engineOf(urls[name]) as Adapters.SqlEngine;
  const client = engine.client(urls[name]);
  await client.query(contractTable[name], []);
  await client.query('DELETE FROM contract_rows', []);
  await client.close();
  return Adapters.contracts.sql({ engine, url: urls[name] });
}

/** The socket.io client as a view uses it: what the server emits is collected, what a view sends is emitted. */
async function socketIoCases(): Promise<readonly Adapters.ContractCase[]> {
  const server = createServer();
  const io = new SocketIoServer(server);
  const received: unknown[] = [];
  const connected = new Promise<{ emit(event: string, data: unknown): unknown }>((resolve) =>
    io.on('connection', (socket) => {
      socket.on('mute', (body: unknown) => received.push(body));
      resolve(socket);
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const infra = back().withPush('socket.io', { url: `http://localhost:${(server.address() as AddressInfo).port}` });
  (infra as unknown as { activate(): void }).activate();
  const channel = Systems.PushChannel.create({ name: 'push:compat', messages: {} });
  const until = async (check: () => boolean, what: string): Promise<void> => {
    for (let tries = 0; !check(); tries += 1) {
      if (tries > 200) throw new Error(what);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  return [
    {
      name: 'an emitted event is collected under its name',
      run: async () => {
        await channel.watch();
        (await connected).emit('orderShipped', { orderId: 'o-1' });
        await until(() => pushDriver().collected().some((message) => message.subject === 'orderShipped'), 'orderShipped never collected');
      },
    },
    {
      name: 'a message sent is emitted to the server',
      run: async () => {
        await pushDriver().send('mute', { orderId: 'o-1' });
        await until(() => received.length === 1, 'mute never received');
        await closeDrivers();
        forgetDrivers();
        io.close();
      },
    },
  ];
}

async function replaceInMongo(collection: string, document: Record<string, unknown>): Promise<void> {
  const { MongoClient } = await import('mongodb');
  const connection = await new MongoClient(urls.mongo).connect();
  try {
    await connection.db().collection(collection).replaceOne({ docId: document['docId'] }, { ...document }, { upsert: true });
  } finally {
    await connection.close();
  }
}

async function main(): Promise<void> {
  const verdicts = [
    await play('mysql', () => sqlCases('mysql')),
    await play('postgres', () => sqlCases('postgres')),
    await play('mongo', async () => Adapters.contracts.document({ engine: engineOf(urls.mongo) as Adapters.DocumentEngine, url: urls.mongo, writeAsService: replaceInMongo })),
    await play('redis', async () => Adapters.contracts.cache({ engine: engineOf(urls.redis) as Adapters.CacheEngine, url: urls.redis })),
    await play('kafka', async () => Adapters.contracts.bus({ engine: engineOf(urls.kafka) as Adapters.BusEngine, config: { url: urls.kafka }, timeoutMs: 20_000 })),
    await play('rabbitmq', async () =>
      Adapters.contracts.bus({ engine: engineOf(urls.rabbitmq) as Adapters.BusEngine, config: { url: urls.rabbitmq, exchange: 'amq.topic' }, timeoutMs: 20_000 }),
    ),
    await play('socket.io', socketIoCases),
  ];
  process.stdout.write(`${MARK}${JSON.stringify(verdicts)}\n`);
}

// Clients may keep a socket open after their contract: the verdict is written, the process may go.
main().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exit(1);
  },
);
