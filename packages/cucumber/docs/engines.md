# Writing an engine

semantic-cucumber observes MySQL, Postgres, MongoDB, Redis, Kafka and RabbitMQ out of the box. For
another store (SQLite, MariaDB, DynamoDB, Elasticsearch, NATS, SQS…), you do not have to wait for
the library: you write an **engine**, usually around a hundred lines, and your views read it like any
other.

Everything on this page is exported by `@semantic-cucumber/system`. Where the infrastructure and
views fit in a suite is explained in [Concepts](concepts.md) and [Reference](reference.md).

## 1. What an engine is

**The view chooses the model, the infrastructure chooses the engine.** A view declares *what* it
reads: rows (`Systems.SqlDatabase`), documents (`Systems.DocumentDatabase`), keys
(`Systems.Cache`) or messages (`Systems.MessageBus`). The infrastructure declares *where*, as a URL
whose **scheme** names the engine:

```ts
back().withDatabase({ url: 'sqlite:///tmp/shop.db' })
```

An engine is therefore three things:

1. **a model**: `sql`, `document`, `cache` or `bus`. It decides which port to fill and which views
   will read it;
2. **URL schemes**, such as `['sqlite']`: what names it in the infrastructure;
3. **a client**: the object that fills the model's port, built from the URL.

The six built-in engines are declared in this same form and go through the same registry. A
third-party engine is not a second-class one.

## 2. The port of its model

The port is **everything** the library will ask of the engine. Nothing else is ever called.

| Model | Factory | Port to fill | What the client factory receives |
|---|---|---|---|
| `sql` | `Engines.sql` | `SqlClient`, plus a `SqlDialect` | the URL |
| `document` | `Engines.document` | `DocumentClient` | the URL |
| `cache` | `Engines.cache` | `RedisClient` | the URL |
| `bus` | `Engines.bus` | `MessageBusClient` | the whole bus configuration (`BusConfig`) |

```ts
type SqlValue = string | number | boolean | null;
type Row = Record<string, unknown>;

interface SqlClient {
  query(sql: string, params: readonly SqlValue[]): Promise<Row[]>;   // the rows of a SELECT, [] otherwise
  close(): Promise<void>;
}

interface DocumentClient {
  readonly engine: string;                                           // 'mongo', for diagnostics
  find(collection: string, where: Where): Promise<Document[]>;       // equalities; a dotted key is a path
  insert(collection: string, document: Document): Promise<void>;
  deleteAll(collection: string, where: Where): Promise<void>;
  fingerprint?(collection: string, where: Where): Promise<string>;   // optional, see section 4
  close(): Promise<void>;
}

interface MessageBusClient {
  subscribe(topics: readonly string[], onMessage: (message: BusMessage) => void): Promise<void>;
  publish(message: BusMessage): Promise<void>;                       // resolves once the bus holds it
  backlog?(published: readonly string[]): Promise<BusBacklog>;       // optional: 'drained' | 'pending' | 'assigning' | 'consuming' | 'unknown'
  tap?(options?: TapOptions): BusTap;                                // optional: reads every topic, from a consumer of its own
  close(): Promise<void>;
}

interface BusMessage {
  readonly topic: string;
  readonly key: Uint8Array | null;                                   // the partition key, null where there is none
  readonly value: Uint8Array;                                        // bytes, carried untouched both ways
  readonly headers?: Readonly<Record<string, string>>;
  readonly contentType?: string;                                     // set for JSON and text, absent for bytes
}

interface RedisClient {
  scan(cursor: string, pattern: string): Promise<ScanPage>;
  type(key: string): Promise<string>;
  get(key: string): Promise<string | null>;
  hGetAll(key: string): Promise<Record<string, string>>;
  lRange(key: string): Promise<string[]>;
  sMembers(key: string): Promise<string[]>;
  zRange(key: string): Promise<string[]>;
  set(key: string, value: string): Promise<void>;
  hSet(key: string, fields: Readonly<Record<string, string>>): Promise<void>;
  pExpire(key: string, milliseconds: number): Promise<void>;
  del(keys: readonly string[]): Promise<void>;
  close(): Promise<void>;
}
```

`subscribe` is called once, with every topic the views declare. `BusConfig` carries `url` and the
options of the built-in buses (`topicPrefix`, `exchange`, `groupId`, `clientId`). An engine ignores
the options that are not its own.

`backlog` tells whether messages are still on their way: `pending`, published on an observed topic and not yet
handed to `onMessage`; `assigning`, a watched topic created during the run exists on the bus and the subscription
has not taken it in yet; `consuming`, published by the suite on one of `published` and not yet acknowledged by the
services. The library reads it before the last reading of a scenario. On `assigning`, it then waits up to 3 s past
the scenario's bound, so an engine answers `assigning` for a topic during 3 s at most in a run, or every scenario
would wait that much longer. An engine that cannot tell leaves it out or
answers `unknown`: the library then waits a fixed delay, only when the suite published. `tap` is a reader of every
topic, from a consumer of its own; an engine that cannot follow every topic leaves it out, and works as usual.

A message is bytes, and the engine carries them untouched both ways: an Avro or Protobuf value turned
into text no longer reads back. Headers are text. The library sets `contentType` when it publishes JSON
or text and leaves it out for bytes; an engine that carries a content type (AMQP) passes it on, the
others ignore it. The contract sends a binary message there and back, key and headers included.

The cache port is Redis's. It serves engines that speak the Redis protocol (Valkey, KeyDB,
Dragonfly).

## 3. Writing the client

All built-in clients follow these four rules:

- **Connect lazily.** Build the client without opening anything: the infrastructure is declared
  when `init.ts` is imported, and a Cucumber dry run must not touch any database. Open on the
  first call, keep the connection, and open again if the first attempt failed (do not cache the
  error).
- **Make the driver an optional dependency.** Load it on the first call (`await import('driver')`),
  and if it is missing, say what to install, rather than failing with `Cannot find module` when the
  support code loads.
- **Listen for connection errors.** At the end of a run, the environment is torn down under the
  connections still open. A driver that emits `'error'` without a listener crashes the process
  while the report is being served. Listen, and drop the lost connection.
- **Never copy the URL into a message.** It often carries a password.

The library calls `close()` at the end of the run. It must not throw on a client that never opened.

## 4. SQL: the dialect

The library's SQL driver writes its statements **once**, against a dialect. That is why a view
reads the same from one engine to another. The dialect says what differs, and nothing more:

```ts
interface SqlDialect {
  readonly engine: string;                                         // 'sqlite'
  quoteIdentifier(identifier: string): string;                     // `t` (MySQL), "t" (Postgres, SQLite)
  placeholder(position: number): string;                           // ? or $1, $2… (position starts at 1)
  jsonText(quotedColumn: string, path: readonly string[]): string; // the text at a path in a JSON column
  parameter(value: unknown): SqlValue;                             // an object becomes the JSON column's text
  readonly catalog?: SqlCatalog;                                   // optional
  readonly fingerprint?: SqlFingerprint;                           // optional
}
```

- `jsonText` serves filters by path (`{ 'payload.status': 'sent' }`): the expression it returns is
  compared with a text parameter.
- `parameter` converts a value before it reaches the driver. An object becomes JSON. It is also
  where to translate what the driver refuses (a boolean, for some). A **`Date`** reaches it for a
  date column (a seed read from a DataTable): `mysql2` and `pg` take it as is; an engine without a
  date type writes it as text (`toISOString()`), never as JSON. A column without time zone (`DATETIME`,
  `TIMESTAMP`, `DATE`) is read and written in UTC, as the built-in `mysql2` and `pg` engines do, whatever the zone
  of the machine running the tests. A case of the SQL contract checks it.
- **The catalog is optional, and so is each of its queries.** Each takes the table's namespace (its
  base or schema) when the table is named `base.table`, and `undefined` for the current one.

  ```ts
  interface SqlCatalog {
    columnsOf?(namespace: string | undefined, table: string): CatalogQuery;     // rows carrying `column_name`
    columnTypesOf?(namespace: string | undefined, table: string): CatalogQuery; // `column_name`, `column_type`
    primaryKeyOf?(namespace: string | undefined, table: string): CatalogQuery;  // the key's columns, `column_name`
    readonly tables?: CatalogQuery;               // the schema's base tables, rows carrying `table_name`
  }

  interface CatalogQuery {
    readonly sql: string;
    readonly params: readonly SqlValue[];
  }
  ```

  Without `primaryKeyOf`, an updated row reads as removed and added; without `columnTypesOf`, a seed
  read from a DataTable (`table.insert(dataTable)`) needs the types declared on the table (`types`),
  and says so; without `tables`, no table the views leave undeclared is watched.
- **The fingerprint is optional.** Without it, a watched table is read in full at each mark. That
  is always correct, only slower. If you provide one, it hashes the columns the catalog's
  `columnsOf` lists, and must meet three requirements, which the contract checks: it **changes** on
  every insert, update and delete (a `COUNT(*)` alone misses an update), it **tells a NULL from a
  value** (`(NULL, 'x')` is not `('x', NULL)`), and it **does not depend on the order** of the rows.

  ```ts
  interface SqlFingerprint {
    select(content: readonly string[]): string;   // one row { n, h }: the count and a hash of the content
  }
  ```

  An engine without a hash function (SQLite) leaves the fingerprint out, and can still name its
  primary keys through its catalog.

The library writes everything else (inserts, updates, `deleteAll`, observed slices, qualified
`base.table` names) against these members. `mysqlDialect` and `postgresDialect` are exported if
you want to read a complete example or start from one.

## 5. Example: a SQLite engine

A complete SQL engine on Node's built-in `node:sqlite` (Node 22.13 or later), with nothing to
install. `sqlite:///tmp/shop.db` opens that file. `sqlite://:memory:` opens a private in-memory
database.

```ts
// test/integration/semantics/systems/engines/sqlite.ts — an engine belongs to the model, like a system
import type { DatabaseSync, StatementSync } from 'node:sqlite';

import { Engines, type Row, type SqlClient, type SqlDialect, type SqlValue } from '@semantic-cucumber/system';

export const sqlite = Engines.sql({
  name: 'sqlite',
  schemes: ['sqlite'],
  dialect: sqliteDialect(),
  client: sqliteClient,
});

// No fingerprint: SQLite has no hash function, so a watched table is read whole at each mark. Its catalog still
// names a table's primary key, so an updated row reads as updated rather than as removed and added.
export function sqliteDialect(): SqlDialect {
  return {
    engine: 'sqlite',
    quoteIdentifier: (identifier) => `"${identifier}"`,
    placeholder: () => '?',
    jsonText: (column, path) => `json_extract(${column}, '$.${path.join('.')}')`,
    parameter: (value) => {
      if (typeof value === 'object' && value !== null) return JSON.stringify(value);
      // node:sqlite binds no boolean; SQLite stores them as 0 and 1 anyway.
      if (typeof value === 'boolean') return value ? 1 : 0;
      return value as SqlValue;
    },
    catalog: {
      primaryKeyOf: (schema, table) => ({
        sql: `SELECT name AS column_name FROM pragma_table_info(?${schema === undefined ? '' : ', ?'}) WHERE pk > 0 ORDER BY pk`,
        params: schema === undefined ? [table] : [table, schema],
      }),
    },
  };
}

export function sqlitePathOf(url: string): string {
  const path = url.replace(/^sqlite:\/\//i, '');
  if (path === '') throw new Error('A sqlite:// URL names its file: sqlite:///tmp/shop.db, or sqlite://:memory:.');
  return path;
}

// The database opens on the first query, never at construction.
export function sqliteClient(url: string): SqlClient {
  const path = sqlitePathOf(url);
  let database: Promise<DatabaseSync> | null = null;

  const open = (): Promise<DatabaseSync> => {
    if (database !== null) return database;
    const opening = openDatabase(path).catch((error: unknown) => {
      // A failed opening is not kept: the next query retries instead of replaying the error.
      if (database === opening) database = null;
      throw error;
    });
    database = opening;
    return opening;
  };

  return {
    async query(sql: string, params: readonly SqlValue[]): Promise<Row[]> {
      const statement = (await open()).prepare(sql);
      if (returnsRows(sql)) return statement.all(...bound(params)) as Row[];
      statement.run(...bound(params));
      return [];
    },

    async close(): Promise<void> {
      if (database === null) return;
      const opened = database;
      database = null;
      (await opened).close();
    },
  };
}

// node:sqlite runs a SELECT through `run` without complaint, and returns nothing.
function returnsRows(sql: string): boolean {
  return /^\s*(select|with|pragma|values)\b/i.test(sql);
}

function bound(params: readonly SqlValue[]): Parameters<StatementSync['run']> {
  return params as Parameters<StatementSync['run']>;
}

async function openDatabase(path: string): Promise<DatabaseSync> {
  // Asked of the runtime rather than imported, so that a bundler unaware of node:sqlite does not look for a package.
  const driver = process.getBuiltinModule?.('node:sqlite') as typeof import('node:sqlite') | undefined;
  if (driver === undefined) throw new Error('node:sqlite is not available: the SQLite engine needs Node 22.13 or later.');
  const database = new driver.DatabaseSync(path);
  // The service under test writes to the same file from another connection: wait for its lock.
  database.exec('PRAGMA busy_timeout = 2000');
  return database;
}
```

## 6. Declare, register, wire

Declare the engine with the factory of its model (`Engines.sql`, `Engines.document`,
`Engines.cache`, `Engines.bus`), as above. Then register it in `init.ts`, **before** the
infrastructure, because the infrastructure reads the URL scheme when it is built:

```ts
// test/integration/semantics/init.ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { back, Engines } from '@semantic-cucumber/system';

import { sqlite } from './systems/engines/sqlite';

Engines.register(sqlite);

const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'sqlite:///tmp/library.db' });

initSemantics({ infra });
```

- A scheme already taken by another engine is **refused**. Silently replacing `mysql://` would
  change what the infrastructure observes without a single line of the suite changing.
  Registering the same engine twice has no effect.
- A URL of another model is redirected with a sentence: *A sqlite:// URL names a SQL database
  (sqlite), which withCache does not take. Declare it with back().withDatabase({ url }).* An
  unknown scheme lists the known ones and points to `Engines.register(…)`.
- `Engines.of(url)` returns the engine a URL names, and `Engines.list()` the registered engines.
  In unit tests, `Engines.forget()` goes back to the built-in engines only, so an engine registered
  by one test does not leak into the next.

**The views do not change.** A `Systems.SqlDatabase` view written for MySQL reads SQLite:

```ts
// semantics/domains/lending/views/loans.db.ts
import { Systems, table } from '@semantic-cucumber/system';

export type LoanRow = { id: number; book: string; member: string; details: string };

class LibraryDb extends Systems.SqlDatabase.with({
  name: 'db:library',
  tables: {
    loans: table<LoanRow>('loans', { key: 'id' }),
  },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('loans');
  }

  lend(book: string, member: string): Promise<void> {
    return this.driver.insert('loans', { book, member, details: { desk: 'main', weeks: 3 } });
  }
}

export const libraryDb = new LibraryDb();
```

## 7. Pass the contract

Each model has a contract: a list of cases that does not depend on any test runner, for you to play
in yours. Each case has a `name` and a `run()`:

The SQL and document contracts also check that the engine reads each row or each document as a plain
object, not as an instance of a class. An engine built on an ORM returns the rows it read, not its
entities.

```ts
// test/integration/semantics/systems/engines/sqlite.contract.test.ts — beside the engine, run by Vitest
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sqlEngineContract } from '@semantic-cucumber/system';
import { beforeAll, describe, it } from 'vitest';

import { sqlite, sqliteClient } from './sqlite';

const url = `sqlite://${join(mkdtempSync(join(tmpdir(), 'sqlite-contract-')), 'contract.db')}`;

describe('the SQLite engine against the SQL contract', () => {
  // The contract table, in the engine's own DDL.
  beforeAll(async () => {
    const client = sqliteClient(url);
    await client.query('CREATE TABLE contract_rows (id INTEGER PRIMARY KEY, label TEXT, payload TEXT, moment DATETIME)', []);
    await client.close();
  });

  for (const check of sqlEngineContract({ engine: sqlite, url })) {
    it(check.name, () => check.run());
  }
});
```

The suite loads `semantics/**/!(*.test).ts`: Cucumber leaves the contract test to Vitest, and `semantic-cucumber
check` names a command of your project that would still load it.

| Contract | Prerequisite |
|---|---|
| `sqlEngineContract({ engine, url, table? })` | a `contract_rows` table: `id` integer key, `label` text, `payload` JSON (or text), `moment` a date and time without time zone (`DATETIME` in SQLite) |
| `documentEngineContract({ engine, url, collection? })` | none (collection `contract_documents` by default) |
| `cacheEngineContract({ engine, url, prefix? })` | none (keys `contract:*`) |
| `busEngineContract({ engine, config, topics?, timeoutMs?, settleBoundMs?, createsTopicsOnPublish? })` | two topics, `contract.first` and `contract.second`, where the engine requires creating them |

The cases run in order and share the store. Each one starts by cleaning up what it uses. A failure
names the case and what is missing ("An update left the fingerprint unchanged"). Fingerprint
cases only run if the engine declares a fingerprint, and catalog cases only for what its catalog
answers. The six built-in engines pass these same
contracts.

A case of the SQL contract writes one row of `contract_rows` in raw SQL, as the service would, and another through
the library with the process in the New York time zone. It then reads both rows back in UTC, then in New York, and
expects the same instant each time.

The bus contract checks one more thing: **observing steals nothing**. A second consumer of the
same topic (standing for the service under test) must receive every message the library
observes. A bus where consumers share a queue (an AMQP queue read directly) fails here, on
purpose.

It also checks what a subscription collects. A message the topic held before the subscription, left by an earlier
run for example, would be credited to the first scenario, so nothing a topic held before subscribing is collected.
A case leaves a message there before subscribing and fails if it is collected. With a bus that keeps its messages,
such as Kafka, the engine discards what precedes the subscription, and RabbitMQ has nothing to discard since its
queue is created when subscribing.

A topic created after the subscription, as a Kafka broker does on its first publication, is read all the same. A
case publishes to a new topic and expects the message within the wait at the end of a scenario (`settleBoundMs`, the
runner's 500 ms by default), the engine answering `assigning` while the subscription takes the topic in. The bus must
create that topic on its first publication. On a broker that refuses it, pass `createsTopicsOnPublish: false` and
the case is left out.

The helpers the contracts are written with, `expectThat`, `expectSame` and `eventually`, are
exported too, if you want to add cases of your own.

## 8. Check it in the report

The contract proves the port; the report proves the rest. Write a view on the engine's URL and a
scenario that measures it (`Then.Fact(…).createdIn(libraryDb.tables.loans, …)`), then run
`semantic-cucumber run`. The system appears in the report under the view's name, with its
measured effects, exactly as it would on MySQL. A watched table on an engine without a
fingerprint is read in full on each scenario: that is the cost, not an error, and the end of the run
says so when it weighs on the run (leave the view out with `watchUnassertedWrites: false`).

## 9. What does not carry over from one engine to another

Portability is the **model's**: what the port says. What each engine does its own way stays its
own way, and a suite played on two stacks will show it:

- the **order** of messages (Kafka guarantees it per partition, RabbitMQ per queue). The bus
  contract does not require it;
- **case** and collation in text comparisons;
- the **shape** of a JSON column read back: an object with some drivers, text with others (the
  contract accepts both);
- the **types** returned: a 64-bit integer may come back as a string.
