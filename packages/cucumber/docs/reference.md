# semantic-cucumber — API reference

This page is the complete reference for the cross-cutting and back-end surface of semantic-cucumber:
packages, activation, infrastructure, actors, use cases, semantic steps, events, systems and views,
outgoing operations, assertions, ways of doing, language, and the command line.

Related pages:

- [Getting started](../README.md) — install and write a first observed scenario.
- [Concepts](concepts.md) — actors, use cases, systems, observables, the measured window.
- [Project structure](project-structure.md) — where `semantics/` and `steps/` files live.
- [Front end](front.md) — pages, `UI.components`/`UI.by` locators, UI gestures, `front()`, the browser port.
- [Writing an engine](engines.md) — plug a database, cache or bus the library does not ship.

## Contents

1. [Packages and installation](#1-packages-and-installation)
2. [Adopting the library step by step](#2-adopting-the-library-step-by-step)
3. [Activate the library: `initSemantics`](#3-activate-the-library-initsemantics)
4. [Describe the infrastructure: `back()`](#4-describe-the-infrastructure-back)
5. [Actors and authentication](#5-actors-and-authentication)
6. [Use cases](#6-use-cases)
7. [Semantic steps](#7-semantic-steps) — and their [placeholders](#placeholders)
8. [What changed vs. what is: `Then.Fact` and its checks](#8-what-changed-vs-what-is-thenfact-and-its-checks)
9. [Events](#9-events)
10. [Systems and views](#10-systems-and-views)
11. [Outgoing operations](#11-outgoing-operations)
12. [Checks: `should`](#12-checks-should)
13. [Ways of doing: `.via`](#13-ways-of-doing-via)
14. [Language](#14-language)
15. [Command line: `semantic-cucumber`](#15-command-line-semantic-cucumber)
16. [`semantic-cucumber.json`](#16-semantic-cucumberjson)
17. [Stacks: one suite, several engines](#17-stacks-one-suite-several-engines)
18. [Running Cucumber yourself: the formatter](#18-running-cucumber-yourself-the-formatter)
19. [Sequence diagrams: `@semantic-cucumber/otel`](#19-sequence-diagrams-semantic-cucumberotel)
20. [Lower-level building blocks](#20-lower-level-building-blocks)

---

## 1. Packages and installation

| package | contains | imported from |
|---|---|---|
| `@semantic-cucumber/cucumber` | all of `@cucumber/cucumber` re-exported; enriched `Given`/`When`/`Then`; `initSemantics`; `Actors`, `UseCases`, `Events`, `createActor`, `ActorProperty`; the step combinators `within`, `throughout`, `immediately`; the front declarations (`UI`, `Kind`, `Browser`); the `semantic-cucumber` CLI | step files and `semantics/` |
| `@semantic-cucumber/system` | `back()`, `Systems.*`, `Operation`, `table`/`collection`/`keys`/`key`/`store`/`topic`/`message`, `derived`, `together`, `entriesOf`, `Drivers.*`, `Engines.*` and the engine contracts | `semantics/` only (views, systems, `init.ts`) |
| `@semantic-cucumber/playwright` | `front()`, `Playwright.*` — see [front.md](front.md) | the `init.ts` of a front-end suite |
| `@semantic-cucumber/otel` | optional instrumentation of the service under test, for sequence diagrams ([§19](#19-sequence-diagrams-semantic-cucumberotel)) | the service under test, at start-up |

Two import rules keep a suite readable and the packages single-instanced:

- **A step file never imports `@semantic-cucumber/system`.** Everything a step needs — the
  combinators, and the types `ReceivedCall`, `RecordedRequest`, `CompositeDelta` and `NamedPartsDelta` — comes from
  `@semantic-cucumber/cucumber`; the rest (views, systems, their decoding helpers) comes from your own
  `semantics/` folder.
- `@semantic-cucumber/cucumber` treats `@semantic-cucumber/system` as a required peer dependency and
  re-exports its combinators without copying them: install both in the same command.

### Install

```bash
npm install --save-dev @cucumber/cucumber @semantic-cucumber/cucumber @semantic-cucumber/system
```

`@cucumber/cucumber` (version 10 or later) is a peer dependency, and so is TypeScript, version 5.4 or later: the
types of `actor.performs` use `NoInfer`, which earlier versions do not know. TypeScript step files need a loader in
the project: `ts-node` or `tsx` (see [`run`](#run)).

### Engine drivers

The client library of each database, cache or bus is an **optional peer dependency** of
`@semantic-cucumber/system`, loaded the first time it is used. Install only those your URLs name:

| URL scheme | engine | install |
|---|---|---|
| `mysql://` | MySQL | `mysql2` |
| `postgres://`, `postgresql://` | PostgreSQL | `pg` |
| `mongodb://`, `mongodb+srv://` | MongoDB | `mongodb` |
| `redis://`, `rediss://` | Redis | `redis` |
| `kafka://` | Kafka | `@confluentinc/kafka-javascript` |
| `amqp://`, `amqps://` | RabbitMQ | `amqplib` |

Another engine can be registered under its own scheme: see [engines.md](engines.md).

---

## 2. Adopting the library step by step

Each step keeps the previous one working. The [README](../README.md#you-already-have-a-cucumber-suite) sums them up, and the [Migrate a first scenario](https://semantic-cucumber.dev/tutorials/migrate-first-scenario) tutorial walks through them.

**Step 1 — change the import, nothing else.**

```ts
import { Given, When, Then, Before } from '@semantic-cucumber/cucumber';

When('I post an order for {string}', async function (sku: string) { /* unchanged */ });
```

The package re-exports the whole of `@cucumber/cucumber` (hooks, `World`, `setDefaultTimeout`,
`DataTable`…). `Given`/`When`/`Then` register exactly as Cucumber does: same overloads, regular
expressions included, arity preserved, raw DocString. Without a call to `initSemantics`, the library is
**strictly inert**: it installs no hook.

**Step 2 — declare an observation and check it.** A view on a system, the infrastructure it plugs into,
and a `Then.Fact` phrase. Your existing `When` steps stay as they are: the reference point is taken
when the scenario enters its group of `When` steps, whatever those steps do.

```ts
// semantics/domains/ordering/views/orders.db.ts
import { Systems, table } from '@semantic-cucumber/system';

export type OrderRow = { id: string; sku: string; quantity: number; status: string };

class OrdersDb extends Systems.SqlDatabase.with({
  name: 'db:orders',
  tables: { orders: table<OrderRow>('orders', { key: 'id' }) },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('orders');
  }
}
export const ordersDb = new OrdersDb();
```

```ts
// semantics/init.ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

initSemantics({
  infra: back().withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' }),
});
```

```ts
// steps/ordering.steps.ts
import { immediately, Then } from '@semantic-cucumber/cucumber';
import { ordersDb } from '../semantics/domains/ordering/views/orders.db';

Then.Fact('an order of {quantity:int} {sku:string} is recorded').createdIn(ordersDb.tables.orders,
  (created, { quantity, sku }) => created.should.contain({ sku, quantity }));

Then.Fact('no order is recorded').not.createdIn(ordersDb.tables.orders, immediately());
```

From then on, the report measures what each `When` changed and flags what moves without being asserted.

**Step 3 — actors, use cases and events, when the tests need them.** See [§5](#5-actors-and-authentication),
[§6](#6-use-cases) and [§9](#9-events).

---

## 3. Activate the library: `initSemantics`

```ts
import { initSemantics } from '@semantic-cucumber/cucumber';

initSemantics(options: SemanticOptions): void

interface SemanticOptions {
  actors?: Record<string, ActorConstructor<Actor>>;  // the actor types; each key is a placeholder type
  infra?: Infra;                                     // back(...) or front(...)
  pages?: readonly AnyPage[];                        // front end, see front.md
  diagnostics?: boolean;                             // narrative-role mismatches, printed at the end of the run
}
```

**A view is not listed: it registers itself when its module loads.** Every view built through `Systems.<Family>`
is reset before each scenario, its tables, collections and keys are watched for unasserted writes, a bus is
subscribed before the first scenario, and a push channel connects at each scenario's first step, then closes with it. A view says otherwise in its declaration
([`resetEachScenario`, `watchUnassertedWrites`](#what-the-run-does-with-a-view)). Your suite must load every
module of `semantics/`, as `semantic-cucumber run` and the configuration `init` writes do (`semantics/**/!(*.test).ts`); a view built
once the run has started is neither reset nor subscribed, and the end of the run says so. Two views of one
name stop the run at its start: the report would show them as one.

Call it **once**, usually from `semantics/init.ts`. The call fixes the order of everything: the
infrastructure registers its drivers (without connecting), then actors, pages and transports are declared,
then observation is installed.

Before the first scenario, the library's own `BeforeAll` hook takes the views built so far, and stops the run
if a bus or a push channel among them has no driver in the infra, naming the view and the line to add. It then
prepares the drivers (for instance loads
the static WireMock mappings), installs the pages and subscribes the message buses. Cucumber runs `BeforeAll`
hooks in the order their files are loaded, and `semantics/` loads before `steps/`: this hook runs **before
your suite's own**. What connects to your application as a user, the WebSocket test client, waits for
the first step instead: by then your `BeforeAll` hooks have run, so a server that resolves the client's
user through your WireMock finds its mocks. The connection is made once, before any measure starts, in a
step hook (Cucumber does not count those among the steps); if it fails, every scenario fails on that
cause. A suite that loads such mocks in a `Before` of the first scenario is still too late for it: load
them in a `BeforeAll`, or give them to
[`withApi({ baseline })`](#withapi-baseurl-baseline-). Both hooks allow themselves
**120 seconds**, independently of `setDefaultTimeout`, because a Kafka consumer may wait up to 60 seconds
for its partitions. At the end of the run, the library closes its connections (buses, caches,
databases). Cucumber counts these hooks in its totals: once `initSemantics` is called, the `hooks` and
`steps` lines of its summary grow (four global hooks, and a few per scenario). Compare the scenarios, not
the steps, before and after.

| option | what it does |
|---|---|
| `actors` | The actor types, by the name the phrases use (`{ customer: Customer, 'internal service': InternalService }`). Each key is also a placeholder type: `{customer}`, `{caller:internal service}` ([placeholders](#placeholders)). A key may not be a base type's name (`int`, `float`, `word`, `string`, `text`, `actor`, `actorName`, `actorType`), and `default` is refused: no actor is ever implied. Optional: a suite driven only by events declares none. See [§5](#5-actors-and-authentication). |
| `infra` | The single infrastructure field, built by `back()` ([§4](#4-describe-the-infrastructure-back)) or `front()` ([front.md](front.md)). It registers the drivers and carries the HTTP and event transports; the suite never imports a driver class. |
| `pages` | The pages of an observed front end. See [front.md](front.md). |
| `diagnostics` | `true` reports narrative-role mismatches at the end of the run. Same as calling `enableDiagnostics()` from your support code. |

### Parameter types belong to your suite

The library declares no Cucumber parameter type: the placeholders of its operations are compiled and
resolved by the library itself, step by step ([placeholders](#placeholders)). A type your suite declares
with `defineParameterType` — imported from `@cucumber/cucumber` or from this package, before or after
`initSemantics` — is usable by name in those placeholders (`{day:weekday}`, or `{weekday}`), its transformer
applied as Cucumber would. Plain `Given`/`When`/`Then` steps stay pure Cucumber: `{actor}` or
`{sku:string}` mean nothing there.

A type your suite declares is global and reaches regex steps too: Cucumber gives a regex capture group to
the type whose regexp is exactly that group's source, and the step then receives the transformed value.
The library warns about each such group before the first scenario, and `semantic-cucumber check` lists
them, with the step's file and line. If it is not meant, change the type's regexp or rewrite the step as
a Cucumber expression. The library's own placeholders never take part in this: each is compiled to a
group no type can match.

### Drivers are resolved on use

Every system resolves its driver at its first read or call, never when its module is imported. The order
in which your files load does not matter.

---

## 4. Describe the infrastructure: `back()`

`back()` builds the infrastructure of a back-end service. Each `.withX(...)` adds one family from plain
configuration — a URL, never a driver instance — and returns a new, immutable builder. Nothing connects
until a scenario needs it.

```ts
import { back } from '@semantic-cucumber/system';

back(config?: { baseUrl?: string; send?: SendRequest }): BackInfra
  .withDatabase([name,] { url })
  .withCache([name,] { url })
  .withBus([name,] { url, topicPrefix?, exchange?, groupId?, clientId? })
  .withApi({ baseUrl, baseline?: { mappings?, files? } })
  .withPush('websocket' | 'sse' | 'socket.io', { url, … })  // or withPush(client)
```

A complete example:

```ts
// semantics/init.ts
import { fileURLToPath } from 'node:url';
import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';
import { Customer } from './actors/customer.actor';
import { ordersDb } from './domains/ordering/views/orders.db';
import { notifiedMails } from './domains/notification/views/notified.cache';

const infra = back({ baseUrl: process.env['ORDERS_URL'] ?? 'http://localhost:3001' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withBus({ url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095', topicPrefix: 'shop', clientId: 'orders-tests' })
  .withCache({ url: process.env['REDIS_URL'] ?? 'redis://localhost:6380' })
  .withApi({
    baseUrl: process.env['MOCK_BASE_URL'] ?? 'http://localhost:9091',
    baseline: { mappings: fileURLToPath(new URL('../mapping', import.meta.url)) },
  });

initSemantics({ actors: { customer: Customer }, infra });
```

### How the library calls your service: `back(config)`

| form | meaning |
|---|---|
| `back({ baseUrl })` | The library builds the HTTP transport used by [use cases](#6-use-cases). |
| `back({ send, baseUrl })` | Your own transport function (custom authentication, headers…). It receives `{ method, path, query?, headers, body? }` and returns `{ status, headers, body }`, the shape the default transport returns. `baseUrl` only says where the application is, so that the report can tell which routes your `When` steps call (see `--http-routes`). Leave it out only for a service called in the test process, without a network address: without it, no call is recorded, the end of the run says so, and the application map shows the routes other services call on it as not measured. |
| `back()` | The library never sends a request: the suite is driven by events, or by its own `When` steps. |

The default transport (`back({ baseUrl })`) uses `fetch`.

- **What it sends.** An object goes as JSON, with `Content-Type: application/json`. A `FormData` goes as
  multipart (fetch writes the boundary), a `URLSearchParams` as a form, bytes as they are. A string is
  sent only when the call gives its `Content-Type`: JSON serialized by hand would otherwise be encoded twice.
- **What it returns.** `{ status, headers, body }`. Header names are lowercase, since HTTP ignores their
  case, and `set-cookie` is always a list. The body is read by the type the response announces: JSON as an
  object, `text/*` and XML as text, anything else as bytes, an empty body as `undefined`; without a type,
  JSON if it parses, text otherwise. A response that announces JSON and sends something else fails the
  call, naming the route and showing how the body starts.
- Every request carries the scenario's W3C `traceparent` header; the actor's own headers take precedence.
  The report describes a binary body by its size and type.

### The URL picks the engine

`withDatabase`, `withCache` and `withBus` read the scheme of the URL to choose the engine
([table above](#engine-drivers)). An unknown scheme throws, listing the supported ones; a URL of the
wrong model is redirected by a sentence (a `redis://` URL given to `withDatabase` tells you to declare it
with `back().withCache`).

**The view chooses the model, the infrastructure chooses the engine.** A view of rows
(`Systems.SqlDatabase`) works unchanged on MySQL and PostgreSQL; a view of rows plugged into a document
database throws at first use, naming the view and the database.

### Named instances

Without a name, `withDatabase`, `withCache` and `withBus` declare the **default** instance. A name declares
another one, which a view designates by name — never by engine:

```ts
back()
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withDatabase('documents', { url: process.env['MONGO_URL'] ?? 'mongodb://localhost:27017/shop' })
  .withBus({ url: 'kafka://localhost:9095' })
  .withBus('audit', { url: 'amqp://localhost:5672' });
```

A view uses `database: 'documents'`, `cache: '<name>'` or `bus: 'audit'` in its declaration
([§10](#10-systems-and-views)). Declaring the same name twice throws. Only the **default** bus publishes
the events of `When.EventReceived`.

### `withDatabase([name,] { url })`

The internal state of the service, in a database: `mysql://` or `postgres://` (rows), `mongodb://`
(documents). Observed only.

### `withCache([name,] { url })`

A Redis cache (`redis://`, `rediss://`), observed by key pattern.

### `withBus([name,] config)`

A message bus: the library observes its topics and publishes the events your scenarios send.

| option | engine | meaning |
|---|---|---|
| `url` | both | `kafka://host:port[,host:port]` or `amqp://` / `amqps://` |
| `topicPrefix` | both | prepended to every topic: `shop` + `inventory` → `shop.inventory` |
| `exchange` | RabbitMQ | the exchange the service publishes to (default `amq.topic`) |
| `groupId` | Kafka | the test consumer group (default: a fresh one per run). A fixed group shared with another consumer splits the partitions, and one the other member holds is never assigned to the suite |
| `clientId` | Kafka | the client id of the test consumer and producer |
| `messageFactories` | both | the formats of the producers whose events the suite publishes, by name ([§9](#9-events)) |

Options of the other engine are ignored, so the same line serves a Kafka stack and a RabbitMQ stack: the
URL alone tells them apart ([§17](#17-stacks-one-suite-several-engines)).

**Kafka.** Subscribing returns only once partitions are assigned (up to 60 seconds; beyond that, an error
names the topics and the group). The default `groupId` is fresh for every run, because a fixed group
rejoined after a killed run would wait for the broker to expire the dead member. What a topic held before the
subscription, left by an earlier run for instance, is never collected, even with a fixed `groupId`. A topic the
service creates during the run, by publishing to it for the first time, is discovered and read within its scenario.

**RabbitMQ.** A topic is a **routing key** on the configured exchange; the patterns `*` (one word) and `#`
(zero or more words) are understood. To observe without stealing, the library binds **its own** exclusive
queue (deleted with the connection): the service's queues receive everything as before. The default
exchange `''` (a service publishing directly into a queue) is refused with an explanation, because
consuming that queue would steal its messages. A missing exchange is reported, never created. Publishing
waits for the broker's confirmation. The partition `key` does not exist in AMQP and is ignored.

### `withApi({ baseUrl, baseline? })`

The external APIs your service calls, served and recorded by a WireMock instance at `baseUrl`. They are
described as [outgoing operations](#11-outgoing-operations). Declare `withApi` once, for the mock server the
external APIs share: a second `withApi` throws. A backend that needs a mock server of its own, or a path of its
own on the shared one, gets a [mount point](#mount-points) in `semantic-cucumber.json` (`mocks.mountPoints`).

`baseline` points at your static WireMock decor, in WireMock's native layout: `mappings` (JSON stub mappings) and
`files` (bodies referenced by `bodyFileName`). The library loads it in its own `BeforeAll` (clean slate,
files before mappings). The folders are read when the run starts, not at import, so a dry run never
touches them. Without `baseline`, nothing is loaded.

Mocks set by scenarios (`succeeds`, `failsWith`, `whenBody`…) are owned by the library: it removes them
between scenarios by their identifier, leaving the baseline intact.

**A scenario's mocks win over the baseline.** The library places them at WireMock priority 1, the
highest; a baseline mapping without a `priority` has WireMock's default (5), so a scenario that mocks an
operation the decor also answers gets its own answer. Between two mocks of the same priority, WireMock
answers with the most recent. Two calls to `succeeds` on the same values update one mock rather than
adding a second (see [outgoing operations](#11-outgoing-operations)). A baseline mapping given priority 1
competes with the scenario's mocks: leave decor mappings at a lower priority (a higher number).

**The baseline is loaded by your suite or by the library, never both.** The library's load starts with a
clean slate: a suite that also loads its own mappings loses those it posted before. Two regimes:

- **The library owns the baseline**: `baseline` points at your mappings folder, and your suite no longer
  loads them (no reset or upload hook of its own).
- **Your suite owns its WireMock** (an existing suite, with its own `Before` that resets and reloads):
  leave `baseline` out. The library only adds its scenario mocks and reads what was called. A mapping of your
  decor named by an operation (`stub: 'mail-provider-send'`) is looked up by that name again at each
  scenario, since a reload gives it a new identifier:

  ```ts
  const infra = back({ baseUrl }).withApi({ baseUrl: process.env.MOCK_BASE_URL ?? 'http://localhost:8081' });
  // your hooks keep doing: Before(async () => { await resetAndLoadMappings(); });
  ```

  Moving to the first regime later (your mappings folder given to `baseline`, your own loading removed) is
  a possible step, not a requirement.

### `withPush(transport, { url, … })`

The channel your service **pushes** on to its clients; the suite connects as one of them, before the first
scenario, and observes what reaches it. The transport is named, each with its own options:

```ts
back().withPush('websocket', {
  url: 'ws://localhost:3003/live',
  protocols: ['bearer', token], // offered in order: a browser cannot set a header on a WebSocket
  subjectField: 'type',         // the default
});

back().withPush('sse', { url: 'http://localhost:3003/live/events', headers: { authorization: `Bearer ${token}` } });

back().withPush('socket.io', { url: 'http://localhost:3003', headers: { authorization: `Bearer ${token}` } });
```

| Transport | URL | Opened with | A view can send |
|---|---|---|---|
| `'websocket'` | `ws://`, `wss://` | Node's own `WebSocket` | yes |
| `'sse'` | `http://`, `https://` | `fetch` | no: the stream goes one way, and a send fails saying so |
| `'socket.io'` | `http://`, `https://`, the server's own | `socket.io-client`, which your project installs (`npm i -D socket.io-client`, of your server's major) and the library loads on first use | yes, emitted |

`headers` are sent when the channel opens, on every transport.

A WebSocket has no standard way to name a message. Most JSON channels put the name in a field of the frame:
`subjectField` names it (`type` by default), the rest of the frame is the body, and a message sent is written
the same way, `{ type: subject, ...body }`. A frame without that field, or that is not JSON, is no message.

A channel with another convention gives a **codec** instead, its two translations, the same for every frame
of the connection:

```ts
back().withPush('websocket', {
  url: 'ws://localhost:3003/rpc',
  codec: {
    // the frame parsed from JSON, or its text; undefined for a frame that is no message
    read: (frame) => ('method' in frame ? { subject: frame.method, body: frame.params } : { subject: `reply:${frame.id}`, body: frame.result }),
    // an object is sent as JSON, a string as is
    write: (subject, body) => ({ jsonrpc: '2.0', method: subject, params: body }),
  },
});
```

A stream of Server-Sent Events names its messages in the standard way: the `event:` line is the subject
(`message` when the server gives none), the `data:` lines the body, as JSON when they are. A server that names
its messages inside the data instead takes `subjectField` or a `codec`, read on the data.

A socket.io channel names its messages itself: the event is the subject, its data the body (the list of them
when it is emitted with several). It takes `url` and `headers` only.

For a transport the library does not open, give your own client: `withPush(client)`.

```ts
import type { PushClient, PushedMessage } from '@semantic-cucumber/system';

interface PushClient {
  open(onMessage: (message: PushedMessage) => void, onClosed?: (reason: string) => void): Promise<void>;
  close(): Promise<void>;
  send?(subject: string, body: unknown): Promise<void>;
}
interface PushedMessage {
  readonly subject: string;
  readonly body: unknown;
}
```

A connection that ends while the run reads it is a cut: call `onClosed` with a sentence that names the channel
and the cause (`The push channel ws://… closed (code 1006).`). Every read of a push channel then fails with it:
nothing pushed afterwards was received, and an absence of push would pass for a silence. The library does not
reconnect. Its own `close` is no cut: the library closes the connection at the end of each scenario, so that a
room joined, a user registered or a late push never reaches the next one, and calls `open` again at the next
scenario's first step. Your client must open a new connection then. The clients the library provides all do.

`send` is optional: a client that only observes leaves it out. A push view sends through its protected
`driver`, from a method of its own: a room to join, a request the server answers.

```ts
class LiveChannel extends Systems.PushChannel.with({ name: 'push:live', messages: { muted: message<MutedNews>('muted') } }) {
  async mute(orderId: string): Promise<void> {
    await this.driver.send('mute', { orderId });
  }
}
```

On a back end, events are published through the bus (`withBus`); a push channel carries what the client
asks of the server, never an event of the domain.

---

## 5. Actors and authentication

### Declare an actor

An actor type extends one of the natures in `Actors`:

```ts
import { Actors } from '@semantic-cucumber/cucumber';

Actors.Human      // a person
Actors.Anonymous  // a visitor with no identity — declared as is, never extended
Actors.System     // a generic system actor
Actors.Cron       // a scheduled trigger
Actors.Consumer   // a message consumer
Actors.Webhook    // an incoming webhook
Actors.Service    // another service calling yours
```

Their class names (`HumanActor`, `SystemActor`, `CronActor`, `ConsumerActor`, `WebhookActor`,
`ServiceActor`) are exported as types, to annotate a value; a class extends `Actors.Human` and its siblings. The
base `Actor` is exported as a type only and cannot be extended.

```ts
// semantics/actors/customer.actor.ts
import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';
import { signToken } from '../support/tokens'; // your own helper

export class Customer extends Actors.Human {
  get email(): string {
    return `${this.name.toLowerCase()}@shop.test`;
  }

  credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${signToken({ sub: this.email })}` } };
  }
}
```

```ts
// semantics/init.ts
initSemantics({ actors: { customer: Customer, visitor: Actors.Anonymous }, /* … */ });
```

The key is the name your phrases use (`'internal service'` is fine). `Actors.Anonymous` throws if you
extend it: declare it directly under the name of your choice.

What an actor exposes:

```ts
readonly name: string;      // "Alice", or the type name when the phrase designates it by type
readonly type: string;
roles: string[];
get unnamed(): boolean;     // designated by its type ("customer")
hasRoles(roles: readonly string[]): void | Promise<void>;  // default: this.roles = [...roles]
credentials(): Credentials;                                // {} by default
authenticate?(): Promise<Credentials | void>;              // optional: sign in through the application
signOut(): void;                                           // provided; cannot be overridden
performs(useCase, input?): Promise<R>;                     // the input object of the use case, see §6
resultOf(useCase): R;                                      // what THIS use case returned the last time, throws if none
```

UI gestures (`navigate`, `click`, `fill`, `choose`, `confirm`…) are described in [front.md](front.md).

```ts
interface Credentials {
  readonly headers?: Readonly<Record<string, string>>;  // back end: merged into every request
  readonly query?: string;
  readonly cookies?: Readonly<Record<string, string | SessionCookie>>;  // front end: a value, or a whole cookie
  readonly storage?: Readonly<Record<string, string>>;  // front end: localStorage
  readonly sessionStorage?: Readonly<Record<string, string>>;  // front end: sessionStorage
}
// SessionCookie = { value, domain?, path?, expires?, httpOnly?, secure?, sameSite? }
```

### Name an actor in a phrase

The actor is written in the phrase, as a placeholder whose type is an actor type: never implied.

- `{customer}` — an actor declared as `customer`. It recognises the type name (`customer`) or a
  proper name (`[A-Z][A-Za-z0-9_-]*`) introduced as a customer; a name introduced as another type throws.
  `{buyer:customer}` gives it another key in the callback's object.
- `{actor}` — any declared actor: the type names first (longest first), then a proper name. Its value is
  typed as the union of the declared actors.

The placeholder holds the word, never the article: the phrase writes it, `the {customer} orders…`, or
`(the ){customer} orders…` to accept both `the customer orders…` and `Alice orders…`.

Designated **by type** (the type name, in `the customer orders…`), the actor is created on first use, one per type and per
scenario. Designated **by name** (`Alice`), it must have been introduced first, by a `Given.Actor` whose
callback **returns** it:

```ts
import { createActor, Given } from '@semantic-cucumber/cucumber';

Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => createActor(actorName, actorType));
```

Introducing the same name twice throws. A name never introduced throws, naming the actor, the
declaration to add and the by-type form. A misspelled type stays an undefined step.

`{actorName}` gives a string, never the actor; `{actorType}` gives the declared type. Each scenario has its
own actors (Cucumber's `World` isolates them). No actor is implied, anonymous or not:
a phrase that names an actor while no actor type is declared throws `… names an actor, and no actor type
is declared. Declare it: initSemantics({ actors: … })`.

A UI phrase written without a subject ("the user opens the catalog") names its actor too: declare the
actor under the word the features use (`actors: { user: Customer }`) and write `'the {user} opens the
catalog'`.

### Authentication

The actor carries its authentication; the library applies it, and knows how to undo it.

- **Signed in by default.** An actor whose `credentials()` is not empty, or that defines `authenticate()`,
  presents its credentials without any phrase saying so.
- **Lazy.** `authenticate()` runs at the actor's **first act** (gesture or request), once all `Given` steps
  have run — so it can read `this.roles` set by a `Background`. Once per scenario, no cache across
  scenarios. On a back end it returns the credentials obtained; on a front end it may return nothing, and
  the library captures the session difference.
- Three phrases state the authentication state of a scenario:

  ```ts
  Given.ActorSignedIn('{actor} is signed in');          // no callback; documentary
  Given.ActorSignedOut('{actor} is not signed in');     // no callback; the library calls signOut()
  Given.ActorHasInvalidCredentials("the {customer}'s session has expired", 'expired session',
    ({ customer }) => customer.expireSession());        // the reason, callback that damages them
  ```

  After `ActorSignedOut`, no header or cookie is presented any more. `ActorHasInvalidCredentials`
  requires a reason in 2nd position; the library records it after running the callback.

Every act records `{ actor, authenticated, invalid? }` in the run. The front-end rights matrix uses it to
build its "Anonymous" column (see [front.md](front.md)); on the back end, a 401 keeps the reason given by
`ActorSignedOut` ("no credentials") or by `ActorHasInvalidCredentials`.

### Roles, access, ownership, facts

```ts
Given.ActorHasRoles('(the ){actor} is allowed to reserve stock', ['reserve']);
```

- **`Given.ActorHasRoles(pattern, roles, callback?)`** — the actor's **authorization context**: what it holds
  that decides whether it may act. It is defined by what it is, not by the outcome it produces: the report
  shows, in the rights matrix, what each role allows (a 2xx) and forbids (a 403). A restricted account that is
  still allowed to do something is a role all the same. Without a callback, the library calls
  `actor.hasRoles(roles)`, which you may override (it can be async: a role held by an external API mocks that
  API). A callback remains possible when the roles depend on a placeholder, or to establish them yourself.
- **A declared scope** — the library judges a right on a scope you declare, never on one it assumes. A
  scope is a value: a warehouse, an account, a country. Three facts make an act judged, compared by equality:

  | Fact | Written with |
  |---|---|
  | a resource is in a scope | `Given.ResourceInScope(pattern, scope?).applyIn(system, callback)` |
  | the actor has access to a scope | `Given.ActorHasAccessToScope(pattern, scope?, callback)`, or `scopes()` on its class |
  | the act targets a resource | a `{x:resource}` placeholder in the `When.ActorPerforms` phrase |

  ```ts
  Given.ResourceInScope('an order {orderId:resource} placed by {owner:scope}')
    .applyIn(ordersDb, (db, { orderId, owner }) => db.placedOrder(orderId, owner));
  Given.ActorHasAccessToScope('(the ){customer} may manage the orders of {owner:scope}',
    ({ customer, owner }) => customer.mayManageOrdersOf(owner));
  When.ActorPerforms('(the ){customer} hides the order {orderId:resource}',
    ({ customer, orderId }) => customer.performs(hideOrder, { orderId }));
  ```

  - **The systems**: placing a resource is creating it somewhere, so `ResourceInScope` names each system it
    prepares by `.applyIn`, as a `Given.Fact` declared alone does. It is a declaration for the report — the
    use case starts from that state, and the system is not silent — never checked: a setup that writes nothing is
    no error. `.applyIn` is the only form: a system in 2nd position is refused at load time.
  - **The scope**: a `{x:scope}` placeholder (a quoted string, given to the callback as a string), or a
    label when it is fixed and said in words, `'another account'`, 2nd. One per phrase.
  - **The resources**: a `{x:resource}` placeholder (a quoted string), or, for resources created from a table or
    with a generated identifier, the identifiers one facet returns — only your suite knows which column
    identifies a resource:

    ```ts
    Given.ResourceInScope('the following orders exist for another account', 'another account')
      .applyIn(ordersDb, async (db, { table }) => {
        await db.insertAll(ANOTHER_ACCOUNT_ID, table);
        return table.hashes().map((row) => row.orderId);
      });
    ```

  - **A scope the actor has by its identity** — the orders a customer placed — goes in `scopes()` on its
    class, like `credentials()`; `ActorHasAccessToScope` is for a scope the scenario makes vary. `scopes()` is
    synchronous and returns labels, compared by equality with the literal labels and the `{x:scope}` values the
    phrases declare; empty by default:

    ```ts
    class Customer extends Actors.Human {
      override scopes(): readonly string[] {
        return [this.name];
      }
    }
    ```
  - **An incomplete declaration is an error.** At load time: a `ResourceInScope` that names a system elsewhere than in `.applyIn`, a scope operation without a scope, two scopes in a
    phrase, a `{x:scope}` outside the two scope operations, a `{x:resource}` outside `ResourceInScope` and
    `When.ActorPerforms`. At run time: a `ResourceInScope` that declares no resource, identifiers that are not
    non-empty strings, or resources designated twice (by placeholder and by the callback's list).
  - **You implement the facts you declare**, as in any Cucumber step: the library does not check the callback
    against its phrase. It records, for each act that targets a resource, the scopes of the actor and of the
    resource, and confronts them with what it measures: a refusal beyond the scope covers the forbidden case, a
    success beyond it is a possible leak, a refusal within it is unexpected, a success it cannot judge is named — see
    Rights in the [concepts](concepts.md). A wrong declaration most often ends in a visible contradiction.

- **`Given.ActorHasProperty(pattern, property)`** — a named fact about the actor that has nothing to do with its
  rights ("the CRM does not know them", "their sign-up is not finished"), shown in the report as a context,
  never as a reason for refusal:

  ```ts
  import { ActorProperty, Given } from '@semantic-cucumber/cucumber';

  const unprovisionedAccount = new ActorProperty('unprovisioned account', {
    establish: (customer: Customer) => accounts.unprovision(customer.email),
  });

  Given.ActorHasProperty('the {actor} account is not provisioned yet', unprovisionedAccount);
  ```

  A fact used by one sentence only is declared in place, the same object without the constant:

  ```ts
  Given.ActorHasProperty('the {actor} account is not provisioned yet', {
    name: 'unprovisioned account',
    establish: (customer: Customer) => accounts.unprovision(customer.email),
  });
  ```

  Keep the constant when several sentences set the same fact. The name is a value or a constant, followed
  like a role (below); a name a function computes is refused.

**Role or property?** Ask whether the sentence answers "is the actor allowed?". If it does, it is a role,
whatever the answer turns out to be; if it does not, it is a property. The account restricted by the identity
provider is a role; the account the CRM has not provisioned yet is a property.

Roles, reasons, scopes, the labels of ways and the names of properties are written as values or as **constants**: the static analysis
reads them without running anything, and follows a `const` of the file or imported from a file of the project, a
member of a constant object or of an enum, an array (whole or spread) and a template of constants to their value.
A value a function computes is refused: `check` names it with its file and line and fails, and the end of a run
names it. A `let`, a parameter or a package import is not followed: a warning, a failure under `--strict`.

---

## 6. Use cases

A use case is what the service does, named for the business. A request and a message are two ways to trigger it:
each is an entry of the use case. On a front, the gestures of the screen are a third (`ui`). Declare use cases in `semantics/domains/<domain>/use-cases.ts` — the folder is the domain. The domains are the
folders of `features/` (the first level; a flat `features/` is one domain named after the project), and `semantics/domains/`
is cut the same: `check` refuses a domain of `semantics/` that `features/` has not, and the report shows its use cases
with the transverse ones until one of the two folders is renamed.

```ts
UseCases.create({
  description: string,                                  // the business name, shown in the report
  http?: HttpEntry                                      // triggered by a request
       | { [trigger: string]: HttpEntry },              // or by several endpoints, each named
  ui?: UiEntry                                          // triggered by gestures on a front
     | { [trigger: string]: UiEntry },                  // or by several ways through the screen
  message?: MessageEvent<Payload>,                      // triggered by an event (§9)
})
// HttpEntry = { route: HttpRoute, access: 'authenticated' | 'restricted' | 'public' | 'login',
//               exec: (http: HttpClient, input: I) => R | Promise<R>,  // no actor: any actor may perform it
//               emptyWhen?: (body: B) => boolean }       // what an empty response is, for a read
// UiEntry   = { access: 'authenticated' | 'restricted' | 'public' | 'login',
//               exec: (actor: Actor, input: I) => R | Promise<R> }  // any actor too, and starts with actor.open(<page>)

actor.performs(useCase)                                 // a use case whose exec declares no input
actor.performs(useCase, { … })                          // the input, always one object

http.call<B = unknown>({ params?, body?, query?, headers?, path? }?): Promise<HttpResponse<B>>
// HttpResponse<B> = { status: number; headers: HttpResponseHeaders; body: B }
```

```ts
// semantics/domains/stock/use-cases.ts
import { UseCases } from '@semantic-cucumber/cucumber';

export type Reservation = { outcome: string };

export const reserveStock = UseCases.create({
  description: 'Reserve the stock of an order',
  http: {
    route: { method: 'POST', path: '/reservations' },
    access: 'authenticated',
    exec: (http, { orderId, sku, quantity }: { orderId: string; sku: string; quantity: number }) =>
      http.call<Reservation>({ body: { orderId, sku, quantity } }),
  },
});
```

- A use case has at least one entry, `http`, `ui` or `message`. Without one it does not compile, is refused when it
  loads, and `semantic-cucumber check` names it at its line. A `ui` entry stands alone: a front's use case and the
  back's one it calls are two use cases, each in the report of its application. `actor.performs(useCase)` goes through `http`; the
  `message` entry through the event a `When.EventReceived` sends, the scenario's `@use-case` tag naming the use
  case. `performs` on a use case only a message triggers is refused, naming the remedy.
- `http` exists only inside `exec`. It is bound to the route and to the actor's authentication, read at
  the moment of the call.
- The `exec` of an `http` entry receives `http`, then the input, and no actor. Any actor may perform the use case,
  because the application decides who is allowed: a visitor who performs a use case declared `authenticated` is how
  you test the refusal, and the scenario's `Then` expects the 401. The actor column of the matrix fills from the
  scenarios played. A value of the actor is passed as input like any other:
  `exec: (http, { customerId }: { customerId: string }) => http.call({ params: { customerId } })`, played by
  `customer.performs(readOrders, { customerId: customer.id })`. Passing it also lets a scenario try someone else's
  identifier.
- The input is one object, even for a single value, and the step passes it by name:
  `customer.performs(refundOrder, { orderId })`. TypeScript names a key that is missing, unknown or of the wrong
  type. Write the `exec` in the shape that suits it:

  | `exec` | The step writes |
  |---|---|
  | `(http, { sku, quantity }: { sku: string; quantity: number }) => …` | `performs(addToCart, { sku, quantity })` |
  | `(http, line: CartLine) => http.call({ body: line })`, the input whole under a named type | `performs(addToCart, { sku, quantity })` |
  | `(http, _input: { id: string }) => http.call()`, an input the call does not read | `performs(archive, { id })` |
  | `(http) => http.call()`, no input | `performs(listOrders)` |
  | `(http, { page }: { page?: number }) => …`, every key optional | `performs(searchOrders, {})` or `performs(searchOrders, { page: 2 })` |

  A use case without input and one whose keys are all optional stay distinct: the first is performed with no second
  argument, and the second always takes an object, `{}` at least.
- An `exec` must not be generic. With `<T extends { id: string }>(http, input: T)`, TypeScript does not infer the
  input, and it refuses the use case with a message that names another cause. Write the type itself,
  `input: { id: string }`.
- `http.call<B>()` types the **body**; the library adds the envelope, `{ status, headers, body: B }`.
- `http.call` options: `params` fills the `:segments` of the path; `path` forces a truly dynamic path; `body` is the
  request body.
- `query` (`?page=2` or `page=2`) and `headers` (`{ 'Idempotency-Key': 'k-1' }`) are added to the actor's.
  A header or a query parameter the actor presents to authenticate cannot be replaced by a call: the
  report files the call under the actor, so the call is refused, naming the way out — declare an actor
  that carries those credentials, or use `Actors.Anonymous`.
- The `route` is a declared fact, read statically for route coverage: `{ method, path }`, the same shape as the
  operations of an external API. `method` is one of `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`; a
  route without its method or path is refused like a use case without entry. The report and the console show it
  as `POST /orders`.
- `emptyWhen` says what an empty response is, in place of the default rule (`null`, `""`, bytes of no length, an empty
  list, an object whose fields are all `null`, `undefined` or `""`, or whose only field is an empty list). A read
  that succeeds on someone else's resource is neutralised when its response is empty, and a possible leak otherwise:
  an envelope such as `{ results: [], size: 0 }` is not empty by default, so an API that answers one writes
  `emptyWhen: (body) => body.results.length === 0`.
- `access` says who may call the route, and is **required**: `'authenticated'` (a caller needs a token),
  `'restricted'` (a caller needs a token and a right beyond it), `'public'` (nobody needs a token) or `'login'` (the route takes credentials and hands a token). Written in plain or
  through a constant, never computed by a function. It sets the cases the use case is expected to cover; a use case
  without it does not compile, is refused when it loads, and `semantic-cucumber check` names it at its line. A
  route declared `authenticated` that a caller without a token passes is reported as an open route.
- A `ui` entry has no client: its `exec` receives the actor, then the input object, and the gestures go
  through the actor. The entry types it as the library's `Actor`, so the `exec` annotates it with no class of your project, and any actor may perform the use case, as with an `http` entry. A visitor who performs one declared `authenticated` is refused by the application, which a `Then.UI.AccessDenied` checks, and what the `exec` needs to know about the actor is passed in the input. The `exec` starts with `actor.open(<page>, params?)`, whose parameters the page's route types
  (`'/orders/:orderId'` asks for `{ orderId }`). A gesture played before any `open` or `navigate` is refused, and
  `check` warns when it cannot name the page an exec opens ([front](front.md#name-what-the-user-wants-a-use-case-of-the-screen)).

### Perform a use case and read its result

```ts
When.ActorPerforms('{caller:internal service} reserves {quantity:int} {sku:string} for the order {orderId:string}',
  ({ caller, quantity, sku, orderId }) => caller.performs(reserveStock, { orderId, sku, quantity }));

Then.Result('{caller:internal service} is told the stock is {outcome:string}').of(reserveStock, (result, { outcome }) =>
  result.body.should.match({ outcome }));
```

- `.of(useCase, (result, { … }) => …)` reads what **this** use case returned the last time the actor of the phrase
  played it, or anyone when the phrase names no actor, typed by its `exec`. Each part of the result carries `should`.
- `.of([readProduct, readDraftProduct], …)` reads the result of the one played last, for a phrase that follows
  several different acts.
- `actor.resultOf(useCase)` returns the same result as plain data, without `should`. It prepares what follows,
  as the identifier of the order just placed, expected by another `Then`.

One use case may be served by several endpoints — a legacy route and a current one. Declare them as one use case
with **named triggers**, each complete, and let the step choose one with `.by`:

```ts
export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    current: {
      route: { method: 'POST', path: '/orders' },
      access: 'authenticated',
      exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }),
    },
    legacy: {
      route: { method: 'POST', path: '/api/orders' },
      access: 'authenticated',
      exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }),
    },
  },
});

When.ActorPerforms('{customer} orders {quantity:int} of {sku:string}', ({ customer, sku, quantity }) =>
  customer.performs(placeOrder.by('current'), { sku, quantity }));
When.ActorPerforms('{customer} orders {quantity:int} of {sku:string} on the {api} API', ({ customer, sku, quantity, api }) =>
  customer.performs(placeOrder.by(api as 'current' | 'legacy'), { sku, quantity }));
```

- Each trigger has its own input object, the one its `exec` declares:
  `customer.performs(placeOrder.by('legacy'), { sku, quantity })`.
- Each trigger has its own checklist of cases, and the use case's cases are their union: two endpoints are two
  paths of code, each of which can break alone. The report names the trigger of each case.
- The analysis reads which trigger a scenario plays without running it: a name written in plain, or a placeholder
  of the phrase, whose value comes from the Gherkin (each `Examples` row its own). `semantic-cucumber check`
  refuses, at its line, a step that plays such a use case without `.by`, a trigger chosen by an expression it
  cannot read, and a name or a Gherkin value the use case does not declare.
- `.of(placeOrder, …)` and `actor.resultOf(placeOrder)` read the last result whatever the trigger, and
  `placeOrder.by('legacy')` that trigger's. A trigger may also be chosen by a way of doing ([§13](#13-ways-of-doing-via)): its replay covers that
  trigger's cases.

---

## 7. Semantic steps

Each keyword offers only **its** operations: `Given.` sets up, `When.` makes things happen, `Then.`
checks. Autocompletion on `Then.` shows only checks, and `Then.ActorPerforms` does not compile. A set-up is
an **established state**, never a replayed action or event: there is no `Given.ActorPerforms` or
`Given.EventReceived`. Each operation shows its description and an example on hover.

**"The actor has already done X."** Write the state that action would have left, set by the view, rather than
the action:

```ts
// Given the order "A-1042" is already in the order history
Given.Fact('the order {orderId:string} is already in the order history').applyIn(ordersDb, (db, { orderId }) =>
  db.tables.orders.insert({ id: orderId, sku: 'SKU-1', quantity: 1, status: 'placed' }),
);
```

Replaying the action would measure it and credit it to this scenario, an act that is not the one it tests; and
the scenario's context would then depend on that other use case working.

**One `When` per scenario.** A scenario with several `When.ActorPerforms` or `When.EventReceived`, the same use case
twice included and even with a `Then` between them, still runs and counts in the run's verdict and in the number of
scenarios: a run that leaves it out plays part of the suite. It counts in no case, dependency nor coverage statistic,
though, because its inputs, effects and status codes would mix and no use case could claim them. The report lists it
among the incomplete ones (**Several Whens**) and keeps it in its lists of scenarios, the end of the run and `check`
name it, and the editor underlines the `When` too many. Its Box gives way to its `When` steps in order, with links to its
Sequence and its Replay. Keep a single `When` and turn what the ones before it set up into a `Given`, as above. On a
front, a step made only of gestures counts too when the scenario has a step that plays a use case of the screen.

| keyword | operations |
|---|---|
| `Given` | `ActorIs`, `ActorHasRoles`, `ActorHasAccessToScope`, `ResourceInScope`, `ActorProperty`, `ActorSignedIn`, `ActorSignedOut`, `ActorHasInvalidCredentials`, `BrowserIs`, `State` |
| `When` | `ActorPerforms`, `EventReceived` |
| `Then` | `Result`, `HttpStatus`, `Fact`, and on a front `Then.UI.RouteIs`, `Then.UI.AccessDenied` and `Then.UI.BusinessRefusal` ([front.md](front.md)) |

| operation | use | 2nd argument | callback |
|---|---|---|---|
| `ActorIs` | `Given` — introduces an actor | — | required; **returns** the actor |
| `ActorHasRoles` | `Given` — authorization context (what it allows, what it forbids) | `roles`, values or constants | optional → `actor.hasRoles` |
| `ActorHasAccessToScope` | `Given` — a scope the actor has access to | a scope, value or constant, unless `{x:scope}` | required |
| `ResourceInScope` | `Given` — resources in a scope; no `{actor}` needed | a scope, value or constant, unless `{x:scope}`; its systems by `.applyIn` | in each `.applyIn`; one returns the identifiers without `{x:resource}` |
| `ActorProperty` | `Given` — a fact about the actor | an `ActorProperty` | none (its `establish` runs) |
| `ActorSignedIn` / `ActorSignedOut` | `Given` — authentication state (401) | — | refused |
| `ActorHasInvalidCredentials` | `Given` — damaged credentials (401) | a reason, value or constant, required | required |
| `BrowserIs` | `Given` — the conditions the browser plays the scenario under ([front.md](front.md#play-a-scenario-under-conditions-of-the-browser)) | the conditions, an object or a callback computing them | none apart from that one |
| `ActorPerforms` | `When` — the measured act | the default way's label ([§13](#13-ways-of-doing-via)); optional | required; returns `.via(…)` and `.forLegacyScenarios(…)` |
| `EventReceived` | `When` — delivers an incoming event ([§9](#9-events)) | — | required, `(incoming, { … })` |
| `Result` | `Then` — what the act returned | — | required |
| `HttpStatus` | `Then` — the status of the last act | — | none |
| `State` | `Given` — establishes a fact | none; its systems by `.applyIn` | in each `.applyIn`, `(system, { … })` |
| `Fact` | `Then` — checks a fact | none; its checks by the verb of what each observes: `.createdIn`, `.requested`, `.sent`, `.shown`, their negations, or `.holdsIn` ([§8](#8-what-changed-vs-what-is-thenfact-and-its-checks)) | by verb |

**One order for every phrase**: the phrase; what qualifies it (scope, roles, reason, default way); what it acts
on (system, operation, in a chained `.applyIn` or check), followed by its time budget; then the expectation or the callback. The callback receives
what the library brings first (system, delta, incoming event), then the named values. Cucumber's step options, when a
phrase needs them, come 2nd, right after the phrase, on any operation:

```ts
Then.Fact('the confirmation is mailed to {to:string}', { timeout: 60_000 }).sent(mailbox.orderConfirmed, within('30s'), (mails, { to }) =>
  mails.should.contain({ body: { to } }));
Then.Fact('no mail is sent').not.sent(mailbox, throughout('3s'));
Then.Fact('the release of the order {orderId:string} is requested').requested(inventory.releaseStock, within('5s'), (calls, { orderId }) =>
  calls.should.contain({ body: { orderId } }));
```

Options anywhere else are refused at load time. Without options, a `within` or a `throughout` gives the step its
timeout itself (see [§8](#8-what-changed-vs-what-is-thenfact-and-its-checks)). `.forLegacyScenarios(…)` is the intended exception: the former body, as
it was.

### Placeholders

A phrase's placeholders belong to the step: each is **named**, its **type** says what it recognises, and
the callback receives **one object** with a key per name. No Cucumber parameter type is created for them:
the library compiles the phrase into a regular expression of its own and resolves each capture before
calling the callback, so a type declared elsewhere never changes what a step captures.

| written | the object holds |
|---|---|
| `{name:type}` | under `name`, a value of the type `type` |
| `{name}` | shorthand for `{name:name}`: a type named `name` must exist — `{int}`, `{customer}`, `{weekday}` |
| `{name:(a\|b\|c)}` | under `name`, one of the strings `"a"`, `"b"`, `"c"` (an option may have several words) |

The types a placeholder may hold:

| type | recognises | value |
|---|---|---|
| `int`, `float` (and Cucumber's `double`, `long`, `bigdecimal`…) | a number | a number |
| `word` | one word, no space: `A-1042` | a string |
| `string` | a quoted string: `"mug-blue"` | a string, without its quotes |
| `text` | any text, up to the next word of the phrase | a string |
| an actor type declared in `initSemantics` (`customer`) | the type name, or a name introduced as one | the actor |
| `actor` | any declared actor | the actor |
| `actorName`, `actorType` | a proper name; a declared type name | a string; the actor type |
| `instant` | `8 days ago`, `in 2 hours`, `now`, `just now`: a count (digits, or a word from `a`/`an` to `twelve`) and second(s), minute(s), hour(s), day(s) or week(s), ago or ahead | an `Instant`: a `Date`, with `orLater()` and `orEarlier()` |
| `duration` | `8 days`, `an hour`, `two weeks`, written as in an instant | a `Duration`: `milliseconds` (a number) |
| `scope`, `resource` | a quoted string, as `string`: a scope (a warehouse, an account…) or a resource in it | a string, without its quotes ([roles, access, ownership](#roles-access-ownership-facts)) |
| a type of your suite (`defineParameterType`) | its regexp | its transformer's value |

An instant is written as in a DataTable cell. The phrase `the request was opened {openedAt:instant}` reads `the
request was opened 8 days ago`, and `openedAt` is the date 8 days before the scenario's now. That now is fixed at the scenario's
first step, so two steps a few milliseconds apart give the same dates. `now()`, exported, gives it to code. A
`duration` is a length, such as the time an address is kept. A suite that already declares a type of the same name
keeps its own.

```ts
When.ActorPerforms('{customer} orders {quantity:int} unit(s) of {sku:string}', ({ customer, quantity, sku }) =>
  customer.performs(placeOrder.by('current'), { sku, quantity }));

When.ActorPerforms('{inviter:merchandiser} invites {invitee:customer}', ({ inviter, invitee }) =>
  inviter.performs(invite, { invitee }));

Given.Fact("the order history of {account:(the customer's|another)} account contains:").applyIn(ordersDb, (db, { account, table }) =>
  db.contains(accountIdOf(account), table.hashes()));
```

- **What the library brings comes first**, then the object: a check of what changed (`.createdIn`, `.requested`…) passes the delta,
  `.applyIn` and the reading of a `.holdsIn` their system, `When.EventReceived` the incoming event —
  `(created, { quantity, sku })`, `(incoming, { docString })`, `(db, { account, table })`. The object holds exactly what the Gherkin says.
- **`table` and `docString` are reserved keys**: the step's DataTable and DocString arrive there. A
  DocString is parsed when it is JSON, the raw text otherwise; a DataTable is never parsed. No placeholder
  may take these names.
- **The rest of the phrase is a Cucumber expression**: optional text `unit(s)`, alternatives `is/are`,
  escapes. A name used twice is refused (`{int} of {int}` → `{done:int} of {total:int}`), and so is `{}`.
- **A type that does not exist is refused**, before any scenario plays and in `semantic-cucumber check`:
  one error lists every such placeholder, with its file, line and phrase, and the types it could hold —
  the library does not see the features, so it does not guess between a word and a quoted string:

  ```
  No type named "orderId", in placeholder {orderId}
    steps/orders.steps.ts:42
    When.ActorPerforms('{customer} opens order {orderId}', …)

  "{orderId}" is shorthand for "{orderId:orderId}": it needs a type named
  "orderId", built in or declared in initSemantics.

  Write the type it holds:
    {orderId:word}     one word, as in: opens order A-1042
    {orderId:string}   a quoted string, as in: opens order "A-1042"
    {orderId:text}     any text, up to the next word of the phrase
  Or, if orderId is an entity of your domain, declare it in initSemantics.
  ```

  A name close to a known type is offered first: `Did you mean {customer}?`. A type added later never
  changes the meaning of an existing placeholder: before it, that placeholder was refused.

**Typed in the editor.** The object's keys and types come from the phrase itself, for a literal phrase.
The actors and your suite's types are known through one generated file, `semantics/semantic-types.generated.ts`,
which augments the library's `SemanticActors`, `SemanticTypes` and `SemanticTypeNames` interfaces from your
`init.ts`. You never write it: `init`, `generate`, `run` and `check` create it, and rewrite it when it no
longer follows `init.ts`, in one line (`✔ … updated: customer added.`). `check --strict` writes nothing and
fails instead, the CI case: commit the file. After editing `initSemantics` by hand, `semantic-cucumber check`
brings the editor in step before any run; the editor's error says so (`no type named (a typo, or one declared
since: run semantic-cucumber check)`). With it, a placeholder naming an unknown type is an error in the
editor already. The file must be compiled with the steps: no step imports it, so a `tsconfig`, a
command or a CI script that leaves `semantics/` out knows none of your types. The error then names the
file to load (`semantic types not loaded`) rather than the placeholder (`no type named`), which would read as a
typo in the phrase. A phrase built at runtime cannot be read: give the object's type explicitly,
`When.ActorPerforms<{ order: Order }>(…)`.

A suite type whose transformer the generator cannot read is listed by name only (`SemanticTypeNames`):
declare its value yourself, in a file of your own, by augmenting `SemanticTypes`:

```ts
declare module '@semantic-cucumber/cucumber' {
  interface SemanticTypes { weekday: number }
}
```

### Rules checked at registration

- **Cucumber Expressions only.** An operation refuses a regular expression. Keep plain
  `Given`/`When`/`Then` for regular expressions.
- **One object, not positional arguments.** A callback declaring more arguments than it receives (one
  object, or what the library brings then the object) is refused, with the form it takes.
- **An actor placeholder is required** by `ActorPerforms` (at least one), and by `ActorHasRoles`,
  `ActorHasAccessToScope`, `ActorProperty`, `ActorSignedIn`, `ActorSignedOut` and `ActorHasInvalidCredentials`
  (exactly one): `{actor}`, or a declared actor type. `Result` and `HttpStatus` take one at most.
- **Literals only** for roles, scope labels and reasons: a computed value is refused at load time.

### Semantic placeholder names

The analysis gives a meaning to these placeholder **names**, whatever their type: `verb`, `action`,
`outcome`, `entity`. `{verb}` and `{action}` recompose the act (with a normalised route such as
`/orders/:id`) for the rights matrix; the types they hold are yours (`{verb:(GET|POST)}`, or a type of your
suite named `verb`). The actor is read by its **type**, never by its name: a placeholder holding an actor
type, or `{actor}`; among several, the one named before `.performs(`. `actorName` and `actorType` are read
by their type too. Any other name (`{state}`, `{handler}`, `{event}`…) is yours, with no meaning to the
analysis.

### Check an HTTP status

```ts
Then.HttpStatus('(the ){actor} receives {int}');
```

The step takes no callback. The library compares the `status` of what the last use case played returned to the
captured number — the placeholder named `status` or `outcome`, otherwise the one that is not the actor — and
**records the outcome**, so a 403 shows in the report (HTTP badge, outcome axis of the matrix) without running
anything. The use case read is the last one the actor of the phrase played, or, when the phrase names no actor
(`'the response status is {int}'`), the last one any actor of the scenario played. A result without `.status`
throws. To check more than the status, read the whole result with `Then.Result(…).of(…)`.

### Check what the act returned

`Then.Result(pattern).of(useCase, (result, { … }) => …)` — the library reads the result of the use case and
hands it to the callback, then the object of the phrase (see [§6](#6-use-cases)). The use cases named are those
whose result the check fits. The phrase names at most one actor: what that actor played is read, or, when it names
none, what any actor of the scenario played.

```ts
Then.Result('{actor} is shown no order').of(listOrders, (result) => result.body.should.beEmpty());

Then.Result('{actor} is answered the order {orderId:string}').of(placeOrder, (result, { orderId }) =>
  result.should.match({ body: { id: orderId }, headers: { location: `/orders/${orderId}` } }));
```

- A result that is a text, a number, bytes or nothing carries `should` too, with `equal`, `match` for an
  expression and `satisfy`: `(reference) => reference.should.match(/^o-\d+$/)`.
- When none of the use cases named was played, the step fails and says which ones were.
- A When that plays no use case, through a function of the project that calls the API for instance, leaves no
  result to read. A phrase shared with scenarios not migrated yet keeps its former body for them, with
  `.forLegacyScenarios`.
- `Then.Result(pattern, callback)` is refused when the step is registered, since the result is read by `.of`.
- A scenario triggered by an event has no result, and the failure names that cause.

### DocString arguments

In an operation (`Then.Fact`, `Then.Result`, `When.ActorPerforms`, `Given.*`), a
DocString reaches the callback under `docString`, **already parsed**: JSON when valid, the raw string
otherwise. It is typed `any`: the code that reads it gives it its type (`incoming.deliver(orderConfirmed, payload)`
types it by the event). A DataTable arrives under `table`, never parsed. Plain
`Given`/`When`/`Then` receive the raw DocString, by position.

### Shared phrases: `.forLegacyScenarios`

A phrase several domains share, `Given the customer email is unconfirmed`, cannot get a semantic definition
next to its old one: Cucumber refuses a text that two definitions match. Give it **one** definition, the
semantic one, and paste the old body after it:

```ts
Given.ActorHasRoles('the {customer} email is unconfirmed', ['email_unconfirmed'])
  .forLegacyScenarios(async () => {
    await stubCustomerProfile({ emailConfirmed: false });
  });
```

- **Which body plays.** A scenario whose **every** step is semantic plays the semantic bodies. A scenario
  that keeps a single non-semantic step is a **legacy scenario**: each of its steps that has a
  `.forLegacyScenarios` body plays that body instead, since the old steps of the scenario rely on what the
  old bodies did. The library decides before the first step, from the whole scenario; there is no tag to
  set. The day a scenario's last old step is migrated, it plays the semantic bodies.
- **What the old body receives**: what the old regex captured, the placeholders' values in order **without
  the actors** (they were plain text in the old regex), a quoted string without its quotes; then the
  DataTable or DocString as Cucumber gives it; `this` is the World. No actor is resolved in a legacy
  scenario.
- **When the phrase splits the text differently**, the old body receives the new values. The old regex
  `/^the request was sent (.*)$/` captured `"8 days ago"`; the phrase `the request was sent {days:int}
  day(s) ago` gives `8`. Rebuild what the old body expected:

  ```ts
  Given.Fact('the request was sent {days:int} day(s) ago').applyIn(requestsDb, (db, { days }) => db.sentDaysAgo(days))
    .forLegacyScenarios(async function (this: World, days: number) {
      this.sentAt = parseAgo(`${days} days ago`); // the old body, given back the text it parsed
    });
  ```
- **Imports during the migration.** A step file keeps the imports its `.forLegacyScenarios` bodies need
  (the old helpers, a mock-server client): the [import rule](project-structure.md#the-import-rule) binds the
  semantic bodies. The imports leave with the last old body, once `semantic-cucumber check` says no
  scenario plays it any more.
- Every operation offers it, after `.via(…)` on `When.ActorPerforms`. A second `.forLegacyScenarios` on the
  same phrase is refused.
- **The analysis and the report** give no meaning to a step played by its old body: no role, fact, use case
  or effect is credited to the legacy scenario, and the Gherkin view says why. The mocks the old body sets
  still count as dependencies.
- **A forgotten old definition is named.** Left next to the semantic one, it makes Cucumber refuse the step
  as ambiguous. `semantic-cucumber check`, and the console at the end of a run, name both definitions and
  say to move the old body into `.forLegacyScenarios`.
- **The end of the migration is visible.** `semantic-cucumber check` names each `.forLegacyScenarios` body
  that no scenario plays any more: remove it.

A semantic body that is written runs: in a scenario whose steps are all semantic, an unfinished one fails
or passes as any test would. A body that throws "not yet implemented" says so as soon as a scenario reaches
it.

---

## 8. What changed vs. what is: `Then.Fact` and its checks

A `Then` that checks systems has one head, `Then.Fact(phrase)`. Each check chains after it, one check per system
that proves the fact. A check reads as it is said: its verb follows what you observe.

| what you observe | what happened | nothing happened |
|---|---|---|
| **stored**: a table, a collection, a key pattern | `.createdIn(table, …)`, `.updatedIn(table, …)`, `.removedFrom(table, …)`; `.changedIn(table, …)` for any change | `.not.createdIn`, `.not.updatedIn`, `.not.removedFrom`; `.not.changedIn` |
| **a call**: a command, a query, a whole external API | `.requested(call, …)` | `.not.requested(call, …)` |
| **a message**: a mail, an event on a topic, a push | `.sent(message, …)` | `.not.sent(message, …)` |
| **the screen**: an element of a page, a toaster or one read as it stands | `.appears(element, …)`, `.disappears(element, …)` during the `When`; `.shown(element, …)` at the check | `.not.appears`, `.not.disappears`; `.not.shown(element)` |
| **what holds now**: the route, the storage and the cookies of the browser, a system read by the function you give | `.holdsIn(target, …)` | `.holdsIn(target, …)` with `rows.should.beEmpty()`, or `kept.should.beAbsent()` for a key of the browser |

How each check reads:

| check | reads | receives | time budget |
|---|---|---|---|
| what happened | what **changed** during the `When` steps | the delta; without a callback, presence alone (at least one element); a call or a mail gives its calls, `{ path, query, body, request }` ([§11](#11-outgoing-operations)) | `within` |
| nothing happened | **nothing** changed, or nothing the filter `(delta, { … }) => …` keeps | — | **required**: `immediately()` or `throughout(…)` |
| `.holdsIn(system, reading, callback)` | what **is** | what the reading returned of the system, each part of it carrying `should` | `within`, `throughout` |
| `.holdsIn(element shown, …)` | what a page **shows** | the projection the library reads; a check of what is shown is written `.shown` / `.not.shown` | `within`, `throughout` |

```ts
Then.Fact('the order {orderId:string} is refunded')
  .requested(payments.refundPayment, (calls, { orderId }) => calls.should.contain({ body: { orderId } }))
  .updatedIn(ordersDb.tables.orders, (updated, { orderId }) =>
    updated.should.contain({ after: { id: orderId, status: 'REFUNDED' } }));

Then.Fact('no mail is sent').not.sent(mailbox, throughout('3s'));
```

- **The declaration says what a target is, not the technique.** An operation declared in a `Mailbox` is a message
  (`.sent`), the same declared in an `ExternalAPI` is a call (`.requested`). A `derived` slice keeps the family of
  its source; derived from one kind of change (`derived(orders.created, …)`), it already is that change and is
  read by `.changedIn`; a `together` takes the family its parts share. Parts of different families have no verb: write one
  check per family, `.not.requested(inventory, immediately()).not.sent(mailbox, immediately())`. A view you write by
  hand that observes something gives it its family: `readonly semanticFamily = 'message' as const`.
- **Each verb refuses a target of another family**, at compile time and at load, and names the verb to write. A
  facet given to `.changedIn` (`orders.updated`) is refused: write `.updatedIn(orders, …)`. `updatedIn` refuses a
  table without a key.

- **The checks of a fact start together**, each with its own budget, and the step waits for all of them. One
  check keeps its own failure; from two, the failure lists them, held or not. The step's timeout is the longest
  budget plus 5 s, unless the phrase's options set one. Cucumber's options go in the head:
  `Then.Fact('…', { timeout: 60_000 })`.
- **A reference point** is taken when the scenario enters its group of `When` steps; every check but `.holdsIn`
  reads what happened since. `.holdsIn` takes none: it reads the present.
- **The delta depends on the target.** A journal (operation, topic, push subject): the entries that
  appeared. `.createdIn` and `.removedFrom`: the rows; `.updatedIn`: `{ before, after }` pairs. A whole table or a composite: a
  `CompositeDelta`, read by its parts: `delta.created`, `delta.updated`, `delta.removed` for a table
  (`updated` only with a key), `delta.<operation>` for an external API.
- **What a page shows is read now**, its mark freezing nothing: a check of what happened in a store is refused on
  it, at compile time and at load. A page element is read by the verbs of the screen, `.appears`, `.disappears` and
  `.shown` (see [front.md](front.md)); the route, the storage and the cookies of the browser by `.holdsIn`.
- **An absence always says when to read it**: `immediately()` when the effect, if any, would already be there (a
  call the service makes before answering), `throughout('3s')` when it may come later (a message consumed, a
  browser's request). Read too early, an absence passes and nothing shows it; the library cannot know when your
  application acts, so you write it. `within` is refused on a check of absence, and `throughout` on a check of what
  happened: a presence held over a window fails at the first round.
  `within(budget)` and `throughout(budget, pollEvery = 250ms)` accept a number of milliseconds, `'20s'`
  or `'500ms'`.
- `Given.Fact` **establishes** (seed data, a mock), `.holdsIn` **checks**. Neither measures, but each
  **mentions** its system: a system referred to only this way is not reported as silent. A `.holdsIn` on a system
  is not an output of the scenario either: it checks the state, it produces nothing.
- `Given` steps are never measured: an effect caused by a set-up is not the effect of any act. An
  interleaved scenario (`When · Then · When · Then`) counts two windows.
- **Reading one kind of change does not cover the table.** A `.createdIn(orders, …)` watches the whole table:
  if the same act also updated or removed rows, the changes no check read are reported as silent effects.
  And such a check that fails names, in its failure, the other kinds of change of the table during the same
  `When`, row by row.
- **The verb reads the table before and after the `When`, not the statements in between.** A row the service
  inserts then updates within the same request is absent before and present after: a creation, read by
  `.createdIn`, in its final state. A key deleted then inserted again is present before and after: an update. A
  check of the other kind fails and says so.
- **A mock the act never calls is reported.** A query the scenario mocks (in a `Given`, or in a fact's
  `establish`) that the act never calls is listed at the end of the run: remove the `Given`, and if the call
  must never happen, assert its absence without a mock (`.not.requested(query, immediately())`, see
  [Prove a call is not made](#prove-a-call-is-not-made)). A mock whose absence a phrase asserts is not reported. A mock an earlier `Given`
  already used (a socket opened by an authenticated actor) is not reported either. A warning, not a failure,
  with four possible causes in no order: the application did not take the path that makes the call, it kept the
  answer in a cache the suite does not reset, it makes the call after the end of the scenario, or the route of the
  stub is not the one it calls (or the scenario does not need the stub). Such a
  mock is not counted as a dependency of the use case either: the report asks to test the failure only of
  external APIs the runs did call.

### Check what changed

Every check of what happened takes the same forms; `.createdIn` stands for any of them here.

```ts
// presence alone: at least one row created
.createdIn(table)
.createdIn(table, within(…))
// callback, which verifies by the should of what it receives
.createdIn(table, (delta, { …placeholders, table, docString }) => delta.should.…)
.createdIn(table, within(…), (delta, { … }) => delta.should.…)
// the step's DataTable, compared in the callback
.createdIn(orders, (delta, { table }) => delta.should.contain(table))
// nothing changed, or nothing the filter keeps
.not.createdIn(table, immediately() | throughout(…), (delta, { … }) => …?)
```

A filter returns what it keeps. One that returns nothing (`undefined`, a `return` forgotten in braces) fails the
step: counted as nothing kept, the absence could never fail.

The type of what the callback reads comes from the target: `.createdIn` on a `table<OrderRow>` delivers the created `OrderRow` rows, read-only.

A DataTable or a DocString is compared where you can read it: in the callback, by the `should` of what was observed
([§12](#12-checks-should)). A step played with one whose definition has no callback, or none that reads it,
is refused at run time, with the form to write:

```
Then.Fact('the following order is recorded:') is played with a DataTable, but its definition has no callback to
compare it. Write it: .createdIn(db:orders, (observed, { table }) => observed.should.contain(table))
```

```gherkin
Then the following order is recorded:
  | customer        | sku      | quantity | status    |
  | alice@shop.test | SKU-1234 | 2        | CONFIRMED |
```

```ts
import { Then, throughout, within } from '@semantic-cucumber/cucumber';

Then.Fact('the following order is recorded:').createdIn(ordersDb.tables.orders, (created, { table }) =>
  created.should.contain(table));

Then.Fact('the stock of {sku:string} drops from {from:int} to {to:int}').updatedIn(stockDb.tables.stock,
  (updated, { sku, from, to }) =>
    updated.should.contain({ before: { sku, available: from }, after: { sku, available: to } }));

Then.Fact('inventory announces that the order {orderId:string} is confirmed').sent(stockEvents.topics.inventory, within('10s'),
  (published, { orderId }) => published.should.contain({ type: 'OrderConfirmed', payload: { orderId } }));

Then.Fact('no confirmation mail is sent about the order {orderId:string}').not.sent(mailbox, throughout('3s', '500ms'), (delta, { orderId }) => delta.orderConfirmed.where({ body: { fields: { orderId } } }));
```

Leave the delta's type out: it comes from the target, and a composite's parts (`delta.orderConfirmed`
above) are typed by name. A part of a mailbox or of an external API holds what its command reads alone, the calls
`{ path, query, body, request }`, each part carrying `should`. So do the parts of commands gathered by `together`,
read under `delta.byLeaf`. The calls no command recognises stay requests, under `delta.byLeaf['<system>:undeclared']`. Annotating it `CompositeDelta` hides them. To name that type in a helper of
`semantics/`, use `NamedPartsDelta<typeof parts>`, exported with `CompositeDelta`.

Without `initSemantics`, a check without a callback throws instead of passing. Error messages name the check you wrote
(`Then.Fact('…').createdIn(…)`).

### Set up or check a state

```ts
Given.Fact('the warehouse holds {units:int} unit(s) of {sku:string}').applyIn(stockDb, (db, { units, sku }) =>
  db.holds(sku, units));

Given.Fact('inventory is unavailable').applyIn(inventory.reserveStock, (reserveStock) => reserveStock.unavailable());

Then.Fact('the warehouse still holds {units:int} unit(s) of {sku:string}').holdsIn(
  stockDb,
  (db, { sku }) => db.stockOf(sku),
  (stock, { units, sku }) => stock.should.contain({ sku, available: units }),
);
```

The callback receives the system first, typed by the system you pass, then the object. A facet written as a
named function is reusable from one phrase to another, with no import of the system:
`const holds = (db: StockDb, { units, sku }: { units: number; sku: string }) => db.holds(sku, units)`.
A callback still written `({ units, sku }) => …` destructures the system and reads `undefined`: TypeScript
refuses it, a suite in JavaScript does not, so look for these when you upgrade one.

**A fact that lives in several systems** is one phrase: declare the fact alone, then one `.applyIn(system,
callback)` per system it lives in — a product in the database and in the search index, a user at the identity
provider and in the local profile, a shipment in the database and its parcel at the carrier.

```ts
Given.Fact('a delivered shipment {shipmentId:string} for order {orderId:string}')
  .applyIn(shippingDb, (db, { shipmentId, orderId }) => db.seedDeliveredShipment(shipmentId, orderId))
  .applyIn(carrier, (carrier, { shipmentId }) => carrier.findParcel.whenParams({ shipmentId }).succeeds());
```

- The facets run in the order written; the first that fails stops the step.
- Each facet receives the values of the phrase, nothing from another facet: an identifier two facets share
  belongs to the fact, so to the phrase.
- Each system becomes an input of the use case in the report.
- Refused: a fact applied nowhere (before the first scenario), two facets in the same system (at load).
- The library trusts the declaration: it does not check that a facet writes in the system it names.
- `.forLegacyScenarios(…)` chains after the facets.
- On the `Then` side, a fact checked in several systems is one `Then.Fact` with one check per system.
- `Given.ResourceInScope(pattern, scope?)` takes the same chain, its only form; at most one facet returns the identifiers.

`stockOf` is a read written in the view (see [SQL views](#sql-views)): a view's `driver` is protected, so
reads and set-ups live in the view, and phrases call them.

`Then.Fact(pattern).holdsIn(system, [within(…) | throughout(…),] reading, callback)`. The reading returns what it
reads of the system, by calling a method of your view for instance, and the callback verifies it with `should`. A
callback that calls no check fails. Under `within` and
`throughout`, the library calls the reading again at each round.

---

## 9. Events

An event is a fact your service consumes. It belongs to **the service that publishes it**: declare it once, in one
file per producer, `semantics/events/<producer>.ts`. The use cases that react to it name it as their `message` entry.

```ts
Events.message<Payload>({
  topic: string,                       // topic (Kafka) or routing key (RabbitMQ)
  event: string,                       // the type on the wire, and the label of the report
  factory?: string,                    // the format, among the channel's messageFactories; optional if it has one
  key?: (payload: Payload) => string,  // the partition key the producer publishes with; none without it
}): MessageEvent<Payload>
```

```ts
// semantics/events/inventory.ts — the events inventory publishes
import { Events } from '@semantic-cucumber/cucumber';

export interface OrderConfirmation { orderId: string; customer: string; sku: string; quantity: number }

export const orderConfirmed = Events.message<OrderConfirmation>({
  topic: 'inventory',
  event: 'OrderConfirmed',
  key: (payload) => payload.orderId,
});
```

```ts
// semantics/domains/notification/use-cases.ts
export const notifyOrderConfirmed = UseCases.create({
  description: 'Tell the customer their order is confirmed',
  message: orderConfirmed,
});
```

```ts
// steps/notification.steps.ts
import { When, type IncomingEvent } from '@semantic-cucumber/cucumber';

When.EventReceived('inventory confirms an order:', (incoming: IncomingEvent, { docString: payload }) =>
  incoming.deliver(orderConfirmed, payload));
```

```gherkin
@use-case:notifyOrderConfirmed
Feature: Tell the customer their order is confirmed
```

```ts
interface IncomingEvent {
  deliver<Payload>(event: MessageEvent<Payload>, payload: Payload): Promise<void>;
  deliver(address: { event: string; topic: string; factory?: string; key?: string }, payload: unknown): Promise<void>;
}
```

- **The format is the producer's**, declared once where the channel is, as named factories:
  `back().withBus({ url, messageFactories: { inventory: (eventName, payload) => ({ type: eventName, payload }) } })`, or on a front
  `withPush('websocket', { url, messageFactories })`. A factory returns an object (sent as JSON), a string (UTF-8)
  or bytes (`Uint8Array`, sent as they are): an Avro or Protobuf producer is one more factory. An event names its
  factory, or takes the only one its channel declares. A channel without factories refuses to send, an event
  naming a factory its channel does not declare is refused when it loads, and `check` names both.
- **The key.** Kafka keeps the order of messages only within a partition, and the key picks it: two events of the
  same order published without a key, on a topic of several partitions, may be read out of order. RabbitMQ has
  no partitions and ignores it, so the same declarations serve both stacks.
- **Declared once.** Two `Events.message` of the same address (`topic` and `event`), wherever they are, are
  refused by `check` with both places. An event a single use case reacts to may be declared in its entry,
  `message: Events.message<P>({ topic, event })`. `topic` and `event` are written in plain: the report, the map
  between services and `check` read them without running.
- `When.EventReceived` opens the observation window and has **no result** (an event does not go through
  `performs`). The incoming event is **given** first, then the phrase's object. `incoming.deliver(event, payload)`
  publishes it: every handler of the service reacts, and the scenario's `@use-case` tag names the one tested. An
  event no declaration names is sent by its address. The library throws if the callback sends nothing.
- **Transport**: the default bus of `back().withBus(…)` publishes; on a front end, see [front.md](front.md).
  The scenario's `traceparent` travels as a message **header** (Kafka headers or AMQP properties), never inside
  the message.
- **One scenario, one use case, named by its tag.** A scenario whose semantic `When.EventReceived` sends an event
  carries `@use-case:<name>`, on its feature (it holds for every scenario), its `Rule`, itself or an `Examples`
  block; the most precise wins. The name is the use case's exported constant, qualified by its domain when two
  domains hold it (`@use-case:notification.mailParcelLeft`). The tag files the scenario under its use case: it is
  not "without model", its writes are the use case's, and the cases of the event (nominal, dependency down when a
  `Then` after the event checks the external API or the mail box stubbed for it) are counted on that use case, in the
  score and its domain. The outage of any other system the reaction calls is only suggested on the use case. A stub called only before the event is no dependency of the reaction. A scenario that checks two effects
  tests a use case that does both, or is two scenarios. One use case is the intention of one handler: two handlers
  of one event are two use cases.
- **Without the tag, incomplete.** The event is delivered, but the scenario counts in no use case: `check` warns,
  at the file and line, naming the use cases its event triggers (a problem only with `--strict`).
- **Refused.** `semantic-cucumber check` refuses, at the file and line, a level naming two use cases, an unknown
  name, a name two domains hold, and a use case the event of the `When` does not trigger. A run refuses the first
  at the `When`, before the event is delivered. A scenario that still plays its former steps (`.forLegacyScenarios`) needs no tag.
- **Restricted mode.** The tag names the use case tested, but every handler of the event reacts, and the library
  cannot tell which one produced an effect. In a scenario an event triggered, what no effect phrase checks is **another reaction** of the
  event, never an unasserted effect: neither the end of the run, `check` nor the report blames it. What its `Then`
  steps check did happen, but which handler produced it is not checked, and the report marks what the reaction called
  "called during the event, provenance unverified".
- **Report**: the "Events" view lists each declared event, its destination, the scenarios that receive it,
  their reactions and the use cases it triggers, each with its cases covered. An event never received is shown as
  "declared, never exercised"; an event no use case declares says so.

To observe what your service **publishes**, declare a [message bus view](#message-bus-views).

---

## 10. Systems and views

A view declares what the tests read from a system, in one object given to its family:

```ts
// semantics/systems/stock.db.ts
import { message, Systems, table } from '@semantic-cucumber/system';

// A view with behaviour extends the class `with` builds.
class StockDb extends Systems.SqlDatabase.with({
  name: 'db:stock',
  tables: { stock: table<{ sku: string; available: number }>('stock', { key: 'sku' }) },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('stock');
  }
}
export const stockDb = new StockDb();

// A view without behaviour is created.
export const liveChannel = Systems.PushChannel.create({
  name: 'push:live',
  messages: { orderShipped: message<{ orderId: string }>('orderShipped') },
});
```

A phrase measures what the view declares: `stockDb.tables.stock.updated`, `liveChannel.messages.orderShipped`.
Type `Systems.` and autocompletion shows the forms:

| `Systems.` | class | family | declared with |
|---|---|---|---|
| `SqlDatabase` | `SqlDatabaseSystem` | rows (MySQL, PostgreSQL) | `.with({ name, database?, tables })` or `.create(…)`; write your own `reset()` |
| `DocumentDatabase` | `DocumentDatabaseSystem` | documents (MongoDB) | `.with({ name, database?, collections })` or `.create(…)` |
| `Cache` | `CacheSystem` | cache (Redis) | `.with({ name, cache?, keys })` or `.create(…)`; write your own `reset()` |
| `MessageBus` | `MessageBusSystem` | events (Kafka, RabbitMQ) | `.with({ name, bus?, topics })` or `.create(…)` |
| `ExternalAPI` | `ExternalApiSystem` | http | `.create({ name, backend?, operations })` or `.with(…)` ([§11](#11-outgoing-operations)) |
| `Mailbox` | `MailboxSystem` | mail | `Systems.Mailbox.create({ name, backend?, operations })`, or `.with(…)` ([§11](#11-outgoing-operations)) |
| `PushChannel` | `PushChannelSystem` | push | `.with({ name, messages })` or `.create(…)` |
| `Browser` | `BrowserSystem` | ui | `.create({ name })`; [front.md](front.md) |
| `BrowserStorage` | `BrowserStorageSystem` | storage (what the browser keeps: `localStorage`, `sessionStorage`, cookies) | `.with({ name, area, keys })` or `.create(…)`; [front.md](front.md#8-check-navigation-storage-and-cookies) |
| `BrowserDatabase` | `BrowserDatabaseSystem` | storage (an IndexedDB database) | `.with({ name, database, version?, stores })` or `.create(…)`; [front.md](front.md#8-check-navigation-storage-and-cookies) |

**A view is declared in one object.** Use `class X extends Systems.SqlDatabase.with({ name, tables })` when
the view has behaviour (a `reset`, a set-up helper, a custom read) and instantiate it with `new X()`; use
`Systems.SqlDatabase.create({ … })` otherwise. The name is written once; without `name` or without its
tables (collections, keys, topics, messages), the declaration does not compile. The name is the system's
identity in the report. A class that extends the family itself (`class X extends Systems.PushChannel`) cannot
be built: TypeScript refuses it, and under a runner that does not type-check, such as `tsx`, building it
throws an error that gives the declaration to write.

### What the run does with a view

Before every scenario, the library calls the `reset()` of every view that has one. It writes none itself: it
cannot know what is leftover from a scenario and what is permanent decor. It does forget its own caches, the
dynamic mocks and the browser state. The views are reset in the order their modules load; a reset that fails,
a parent table emptied before its child, is tried again after the others, pass after pass while one succeeds,
so write a `reset()` that can run twice.

Two fields of the declaration change that, both `true` by default:

```ts
class CountriesDb extends Systems.SqlDatabase.with({
  name: 'db:countries',
  tables: { countries: table('countries') },
  resetEachScenario: false,      // reference data loaded once: never reset between scenarios
  watchUnassertedWrites: false,  // its writes are not told when no effect phrase checks them
}) {}
```

- `resetEachScenario: false` keeps the view's data from one scenario to the next, or leaves the call to your
  own hooks. `true` written on a view without `reset()` is refused when the view is built.
- `watchUnassertedWrites: false` takes the view's tables, collections and keys out of the watch for unasserted
  writes (a database, a cache or a browser storage view only). Its journals are untouched.

A bus or a push channel is always subscribed: a view you do not want subscribed is a view you do not import.

### SQL views

```ts
import { Systems, table } from '@semantic-cucumber/system';

export type StockRow = { sku: string; available: number };

class StockDb extends Systems.SqlDatabase.with({
  name: 'db:stock',
  tables: { stock: table<StockRow>('stock', { key: 'sku' }) },
}) {
  async holds(sku: string, available: number): Promise<void> {
    await this.driver.deleteAll('stock', { sku });
    await this.driver.insert('stock', { sku, available });
  }

  stockOf(sku: string): Promise<StockRow[]> {
    return this.driver.rows<StockRow>('stock', { sku });
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('stock');
  }
}

export const stockDb = new StockDb();
```

**`table<R>(name, { key?, where?, columns?, types? })`**

- `name` is `table` or **`base.table`**: a table of another database on the same MySQL server, or of
  another schema in PostgreSQL, read through the same connection — an audit trail, a reference base, an
  outbox (`table<OrderEventRow>('audit.order_events')`). Each part is checked as an identifier.
- The **key** decides what can be measured. Every table can be checked by `.createdIn` and `.removedFrom`;
  `.updatedIn` (`{ before, after }[]`) exists **only** with a key. The whole table is observable too (a
  `CompositeDelta`; `.not.changedIn` on it then covers the three kinds of change; a `.changedIn` callback reads
  `const { created, updated } = delta`). A key present before and after
  the act is the same row: a service that deletes then inserts it **updates** it, and a `.createdIn` check
  sees nothing — its failure shows the update.
- `where` restricts the table to a slice. A `null` value keeps the rows whose column is empty (`IS NULL`):
  `where: { tracking_number: null }`. A write a phrase checks through the whole table is not told again by a
  slice of it; a write checked through a slice only is still told by the whole table.
- `columns` names the column each property is stored in, when the database does not speak like the
  domain. The facets then deliver entries named in properties, and `key` and `where` name properties too;
  a column the dictionary leaves out keeps its own name:

  ```ts
  type StockEntry = { sku: string; binCode: string | null; warehouseId: string };

  tables: {
    stock: table<StockEntry>('stock_entry', {
      key: 'sku',
      columns: { sku: 'product_sku', binCode: 'bin_code', warehouseId: 'id_warehouse' },
    }),
  },
  ```

- **`insert(entries)`** on a declared table prepares a scenario: one entry or a list, each stored in its
  declared columns; a column it omits is left to the database (an auto-increment id). A property set to
  `undefined` is refused before any query, naming the table, the property and its column: leave it out, or
  give it `null`. A view keeps its
  business method, and the method gets one line:

  ```ts
  contains(warehouseId: string, entries: Partial<StockEntry>[]): Promise<void> {
    return this.tables.stock.insert(entries.map((entry) => ({ ...entry, warehouseId })));
  }
  ```

- **`insert(dataTable, { defaults? })`** writes a DataTable the way a `Then` reads one: one row per entry, a
  header per property, each cell read by the **type of its column**, never by its look. `<null>` is NULL; an
  empty cell is `''` under a text column and refused elsewhere; `true`/`false` go to a boolean (a MySQL
  `TINYINT(1)` included); a valid JSON text to a JSON column; `now`, `3 days ago`, `in 2 hours` to a date
  column — and to an integer column, as epoch milliseconds (a number is never read as a date). These instants
  come from the scenario's clock, the one a `Then` compares to. The built-in engines write and read a SQL column
  without time zone (`DATETIME`, `TIMESTAMP`, `DATE`) in UTC, so the service must write it in UTC too, or what it
  wrote reads back shifted by its zone. `defaults`, an object or a function of the
  entry read, fills what the DataTable does not say; the cells win:

  ```ts
  Given.Fact('the following orders exist:').applyIn(ordersDb, (db, { table }) =>
    db.tables.orders.insert(table, { defaults: (order) => ({ ...DEFAULT_ORDER, reference: `REF-${order.id}` }) }),
  );
  ```

  ```gherkin
  Given the following orders exist:
    | id     | sku   | quantity | placed_at  | shipped_at |
    | A-1042 | SKU-1 | 2        | 3 days ago | <null>     |
  ```

  The types are read from the engine's catalog, once per table. **`types`** on the table declares them
  where the catalog says nothing (SQLite, a collection) or says it wrong, and is read first:
  `table<OrderRow>('orders', { types: { placed_at: 'number' } })` — `string`, `number`, `boolean`, `json` or `date`.
  **A header the table has no column for is left out**, without error: a row may describe one entity projected
  into several systems (a `Given.Fact` with several `applyIn`), and that column is another system's. The catalog
  says which columns exist, `types` only how to read them; on an engine without a catalog, the declared types are
  the table's columns (guessing would read `"007"` as `7`). A DataTable none of whose headers is a column of the
  table would write nothing: it is refused before any write, naming the table's columns.

- **`rows(where?)`** on a declared table reads its rows as they stand, named in properties like `insert`
  writes them, filtered by properties (a dotted key looks inside a JSON column), the declaration's own
  `where` included: `await this.tables.stock.rows({ warehouseId })`.

**`this.driver` in a SQL view** (`SqlDriver`, engine-neutral, protected — reachable from the view's own methods):

| method | |
|---|---|
| `rows(table, where?)` | read rows |
| `insert(table, values)` | insert a row |
| `update(table, where, values)` | update rows |
| `deleteAll(table, where?)` | delete rows |
| `sql(statement, params?)` | raw SQL escape hatch, specific to the engine |

An **object** field is a JSON column (`JSON` in MySQL, `jsonb` in PostgreSQL), serialised by the library;
a **dotted key** filters inside it: `where: { 'payload.status': 'sent' }`. A watched table
(every declared table, unless its view says [`watchUnassertedWrites: false`](#what-the-run-does-with-a-view)) is fingerprinted server-side on MySQL and on
PostgreSQL, instead of being read in full; an engine without a fingerprint (SQLite, a third-party engine) has it read
in full at each mark: always right, only slower, and the cost notice says so.

### Document views

```ts
import { collection, Systems } from '@semantic-cucumber/system';

export type ProductDoc = { sku: string; product: { warehouse_id: string; label: string } };

export const products = Systems.DocumentDatabase.create({
  name: 'db:products',
  database: 'documents',     // a named instance of the infra; omitted: the default database
  collections: { product: collection<ProductDoc>('products', { key: 'sku' }) },
});
```

`collection<D>(name, { key?, where? })` is checked like a table. `this.driver` (`DocumentDriver`)
offers `rows(collection, where?)`, `insert(collection, document)` (nested documents, no cast needed) and
`deleteAll(collection, where?)`; filters accept paths (`{ 'product.warehouse_id': … }`). MongoDB fingerprints
a watched collection server-side, so it is not read in full.

### Cache views

```ts
import { keys, Systems, type KeyEntry } from '@semantic-cucumber/system';

export type NotifiedEntry = KeyEntry<string>;

export class NotifiedMails extends Systems.Cache.with({
  name: 'cache:notified',
  keys: { notified: keys<string>('notified:*') },
}) {
  remember(template: string, orderId: string, customer: string): Promise<void> {
    return this.driver.set(`notified:${template}:${orderId}`, customer, { ttlMs: 7 * 24 * 60 * 60 * 1000 });
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('notified:*');
  }
}

export const notifiedMails = new NotifiedMails();
```

- `keys<V>(pattern)` declares a slice read with `SCAN MATCH` (the pattern is required). Each entry is a
  `KeyEntry<V> = { key, value }`.
- The value is read **according to its Redis type**: string → `string`; hash → `Record<string, string>`;
  list → `string[]`; set → sorted `string[]`; sorted set → `string[]` by score. No conversion is made (decode
  a number with [`derived`](#derived-and-composite-observables)); `V` types without checking.
- The key is the identity, so `.createdIn`, `.updatedIn` and `.removedFrom` **always** apply. An expired key
  counts as removed.
- Set up in the view: `this.driver.set(key, value, { ttlMs? })` (a string → `SET`, an object → exactly that
  hash) and `this.driver.deleteAll(pattern)`. No pub/sub.

```ts
Then.Fact('the confirmation of the order {orderId:string} is remembered as mailed to {customer:string}')
  .createdIn(
    notifiedMails.keys.notified,
    within('15s'),
    (created, { orderId, customer }) =>
      created.should.contain({ key: `notified:order-confirmed:${orderId}`, value: customer }),
  );
```

### Message bus views

A bus view declares the topics your service publishes to, the counterpart of `table()`:

```ts
import { Systems, topic } from '@semantic-cucumber/system';

export type StockEvent =
  | { type: 'OrderConfirmed'; payload: { orderId: string; sku: string; quantity: number } }
  | { type: 'StockShortage'; payload: { orderId: string; requested: number; available: number } };

export const stockEvents = Systems.MessageBus.create({
  name: 'bus:inventory',
  topics: { inventory: topic<StockEvent>('inventory') },
});
```

- Each topic is a journal (`stockEvents.topics.inventory`), reported as `bus:<topic>` — never the engine
  nor the prefix, so the report reads the same on Kafka and RabbitMQ.
- **The body is read as JSON**, typed by `topic<StockEvent>()` (`unknown` without a type). A body that is not
  JSON fails the step that reads it, naming the topic and showing how the body starts.
- `topic(name, decode)` is for the rest: another format, the key or the headers joined to the body, an envelope
  to take off. `decode` receives a `TopicMessage`: `value` (the bytes, untouched), `key`, `headers`, and the
  readings `text()`, `json<T>()`, `keyText()`. An Avro value behind the Confluent header reads from the bytes:
  `topic('orders', (message) => orderSchema.fromBuffer(Buffer.from(message.value.subarray(5))))`.
- Only the messages that arrived since the mark are decoded: a message another run left on the topic fails
  nothing.
- **The library subscribes by itself.** Before the first scenario, each view declares its topics, then a
  single subscription per bus takes them all: several views on one bus, or the same topic in two views,
  do not conflict. A topic declared after that point throws, because its earlier messages would be
  missing.
- `topicPrefix` of the bus applies: `shop` + `inventory` → `shop.inventory`.
- `bus: '<name>'` designates a [named bus](#named-instances).

### Push views

```ts
import { message, Systems } from '@semantic-cucumber/system';

export const liveChannel = Systems.PushChannel.create({
  name: 'push:live',
  messages: {
    orderShipped: message<{ orderId: string; trackingNumber: string }>('orderShipped'),
  },
});
```

`message<T>(subject)` declares a kind of pushed message by its subject. `liveChannel.messages.orderShipped`
is the journal of their bodies, typed `T`, named after the view (`push:live:orderShipped`) and read lazily.
`message(subject, decode)` instead hands each body to `decode`, for an envelope of your own.

Neither the subject nor the body is on the wire: the channel splits each message it receives into the two,
`{ subject, body }`, the way its transport names messages ([`withPush`](#withpushtransport--url--)): with
socket.io, the event name and its data; with SSE, `event:` and `data:`; with a WebSocket, a field of the frame
(`type` by default) and the rest of it, or your codec. The library opens the channel once, before the first
step, after your suite's `BeforeAll` hooks and before any measure (see
[the hooks' order](#3-activate-the-library-initsemantics)). It stays connected for the whole run, so a step
that only says a client "is listening" has nothing left to do: remove it rather than keep it empty.

### Derived and composite observables

- **`derived(source, label, project)`** — a projection of an observable's delta, computed at read time.
  It decodes or reshapes; it never carries a scenario value. A derived observable shares the read of its
  source. `project` receives the source's delta — for a facet such as `created`, the rows it holds — and
  what it returns is what the phrase's callback receives:

  ```ts
  // semantics/…/views/stock.db.ts — SQL columns in, the table's own vocabulary out
  type StockSqlRow = { product_sku: string; bin_code: string; id_warehouse: string };

  export const stockEntriesAdded = derived(
    stockDb.tables.stock.created,
    'stock entries added',
    (rows: StockSqlRow[]) => rows.map((row) => ({ sku: row.product_sku, binCode: row.bin_code, warehouseId: row.id_warehouse })),
  );

  // steps/stock.steps.ts — the DataTable says sku, not product_sku
  Then.Fact('the stock gains').changedIn(stockEntriesAdded, (added, { table }) =>
    added.should.containExactly(table),
  );
  ```

  A filter that depends on the phrase (`warehouseId` above) stays in the callback: a derived observable is
  built once, when the module loads, and never sees the phrase's values.
- **`together(name, ...observables)`** — gathers several observables into a composite, whose delta is a
  `CompositeDelta`.
- **`entriesOf(delta)`** — flattens the delta of a log (calls, messages), or of a composite of logs, into its entries. A state's delta is refused, its created, updated and removed rows being read instead, and so is a shape it cannot read: an empty list would say nothing happened.

Keep such decoding helpers in `semantics/`, next to the view, so step files never import
`@semantic-cucumber/system`.

For your own observable, extend `JournalObservable<E>` (implement `entries()`) or `StateObservable<R>`
(implement `rows()`).

---

## 11. Outgoing operations

An outgoing operation is a call your service makes to a third party. The library serves it (a mock) and
records it (a journal), through the WireMock instance of [`withApi`](#withapi-baseurl-baseline-).

```ts
Operation.command({ description, match: { method, path, body?: { contains: [...] }, headers? }, query?, stub? })
Operation.query({ /* same fields */ })
```

- A **command** changes the third party: its call is an effect, flagged if no phrase measures it.
- A **query** reads: it is observable (the journal of responses received) but it is never an effect.
- **`match`** is declarative — never a predicate — and serves both to recognise the call and to serve the
  mock:
  - `path` may contain parameters (`/products/:sku/index`); query-string parameters are declared in
    `query: ['…']`.
  - `body.contains`: at least one element of the body carries these values; an array value means "one of
    them".
  - `headers`: a constraint on **serving** only. A call without the right header no longer finds its mock,
    so the scenario fails — that is coverage (a service that stopped sending its token would otherwise stay
    green). Recognising a received call still uses the route and the body.
- `stub` names a mapping of your baseline that already serves the operation. You rarely need it: a call is
  recognised by its route and body, whichever mapping served it, so phrases and absences work without
  it. Only `all()`, which reads the calls of the operation's own mapping, needs it when your baseline serves
  the operation and no scenario mocks it: give the mapping's `name`.

### Prove a call is not made

To prove that the act no longer takes a path — say, it no longer asks the CRM for the account — check the
operation's absence in a `Then`. Do not mock it in a `Given` so that a call would fail the test: that is a
check disguised as a context, which assumes how the application reacts. The library records the calls no
mapping serves too, so the absence needs no mock:

```ts
Then.Fact('the CRM is never asked for the customer account').not.requested(crm.findAccount, immediately());
```

### Declare an external API

Without behaviour of its own, one object:

```ts
import { Operation, Systems } from '@semantic-cucumber/system';

export const inventory = Systems.ExternalAPI.create({
  backend: 'inventory',
  name: 'reservations',
  operations: {
    reserveStock: Operation.command({
      description: 'Reserve the stock of an order',
      match: { method: 'POST', path: '/reservations', headers: { Authorization: `Bearer ${ORDERS_SERVICE_TOKEN}` } },
    }),
  },
});
```

The result is an **instance** that exposes its operations (`inventory.reserveStock`) and **is** the
composite of its outgoing effects (the commands; queries are excluded). `backend` and `name` form the
system's identity in the report (`inventory:reservations`). "The API receives no command" is simply:

```ts
Then.Fact('inventory receives no command').not.requested(inventory, immediately());
```

The whole also counts the calls on its commands' routes that no command recognises by its body — a mail of
a kind you did not declare: "no mail is sent" means none at all. Such a call, when no effect phrase checks it,
is reported as an unverified effect named `<system>:undeclared`. It only exists when a command filters on
the body; without that, every call on a route is one of its commands.

A query is the effect of nothing, so it is not part of that composite: to check that a query is not
called, observe the query itself (`Then.Fact('…').not.requested(inventory.readStock, immediately())`). A system
that declares only queries has nothing to observe as a whole, and a check on it is refused:
any assertion on it would pass.

A mailbox without behaviour of its own is created the same way, with `Systems.Mailbox.create({ name, operations })`.
With behaviour of its own (a custom read, a failure mode), extend the base class built by `.with` and call
`create()`:

```ts
import { Operation, Systems } from '@semantic-cucumber/system';

class Mailbox extends Systems.Mailbox.with({
  name: 'mail:outbox',
  operations: {
    orderConfirmed: Operation.command({
      description: 'Send an order-confirmed mail',
      match: { method: 'POST', path: '/mailer/v1/messages', body: { contains: [{ kind: 'order-confirmed' }] } },
    }),
  },
}) {
  // its own read or failure mode, which reaches the driver through this.driver
}

export const mailbox = Mailbox.create();
```

Inside the class, `this.driver` reaches the driver, resolved on use. Which driver serves a system is
decided by the `infra`, so the same system works behind a back end or a front end.

### Stub a response

On a bound operation (typically inside a `Given.Fact`):

| method | |
|---|---|
| `succeeds(body?)` | answer 2xx |
| `succeedsWithFile(path, options?)` | answer 2xx with the content of a file of the project |
| `merges(partial)` | answer 2xx, built on the response already placed, or else the declared base |
| `failsWith(status, body?)` | answer an error |
| `unknownResource()` | answer "not found" |
| `unavailable()` | answer "unavailable" |
| `whenParams(params)` | then any of the verbs above, for the requests whose path or query parameters have these values (`{ sku: 'mug-blue' }`) |
| `whenBody.equals(json)` / `whenBody.contains(...json)` | then any of the verbs above, depending on the request body: `equals`, the whole body (array order ignored); `contains`, at least one object of the body, at any depth, carries all these values together (an array value means one of them) |

What chooses the requests comes before the verb, and the verb only configures the response. With `whenParams`, two calls in
the same scenario get different answers for two resources. `readProduct.whenParams({ sku: 'mug-blue' }).succeeds(mug)`
answers that product only, and `whenParams({ sku }).succeeds()`, its base response. A verb given the params itself,
the former `succeeds(where, body)`, is refused with the form to write.

**What `equals` and `contains` compare.** `whenBody.equals(json)` matches the whole body, array order
ignored. `whenBody.contains(json)` — like `match.body.contains` — matches when one object of the body, at any
depth, carries all these values together; an array value means one of them:

```ts
// matches { "recipients": [{ "recipient": "a@x.io", "kind": "report" }] }
// and not  { "recipients": [{ "recipient": "a@x.io" }, { "kind": "report" }] }: the values are on two objects
mailer.send.whenBody.contains({ recipient: 'a@x.io', kind: ['report', 'report-v2'] }).succeeds();
```

A number matches its exact text (`1` and `"1"`), as WireMock reads it. The mock and the library's check apply
the same rule, so a call the mock answers is a call the assertion recognises.

```ts
Given.Fact('inventory can reserve the stock').applyIn(inventory.reserveStock, (reserveStock) =>
  reserveStock.succeeds({ outcome: 'RESERVED' }));
```

**Answering with a file.** A photo, a thumbnail or a PDF invoice is answered by `succeedsWithFile`, with the
content of a file given by its path from the root of the project:

```ts
Given.Fact('the thumbnails can be shown').applyIn(photos.thumbnail, (thumbnail) =>
  thumbnail.succeedsWithFile('fixtures/beach.jpg'));
```

The content type comes from the extension (jpg, jpeg, png, gif, webp, svg, pdf, csv, txt, xml, html). For
another extension, give it: `succeedsWithFile('fixtures/export.bin', { contentType: 'application/octet-stream' })`.
A missing file, or an unknown extension without a type, fails the `Given` that sets the mock. The report shows
the call with the name, type and size of the file it got, never its bytes.

**`succeeds` builds on the response already placed; an error replaces it.** The body of `succeeds` may be a
function of `prev`, the body already placed for the same resource (the same `whenParams`, or the same request
body after `whenBody`): `undefined` the first time, forgotten at the end of each scenario. A response that
several `Given` describe piece by piece is built that way, with no state of your own — typically an
identity an external API serves, each `Given` setting one of its attributes:

```ts
const SIGNED_IN_CUSTOMER = { country: 'FR', roles: ['customer'] };

export class Customer extends Actors.Human {
  override async hasRoles(roles: readonly string[]): Promise<void> {
    await super.hasRoles(roles);
    await profiles.readProfile.succeeds((prev) => ({ ...(prev ?? SIGNED_IN_CUSTOMER), roles: [...roles] }));
  }

  livesIn(country: string): Promise<void> {
    return profiles.readProfile.succeeds((prev) => ({ ...(prev ?? SIGNED_IN_CUSTOMER), country }));
  }
}
```

`Given the customer lives in "ES"` then `Given the customer is a premium customer` leave one `readProfile`
answering `{ country: 'ES', roles: ['premium'] }`. An error (`failsWith`, `unknownResource`,
`unavailable`) describes an incident, not the resource: it replaces what was placed, and takes no `prev`.

**A base response, and touches merged onto it.** Declare the base once, on the operation, as `response`: a
`succeeds()` without body serves it, and `prev` is the base the first time. A typed constant gives the
operation its response type, so `prev` needs no cast. `merges(partial)` then says only what a `Given` changes:

```ts
const SIGNED_IN_CUSTOMER: Profile = { country: 'FR', roles: ['customer'] };

const profiles = Systems.ExternalAPI.create({
  name: 'profiles',
  operations: {
    readProfile: Operation.query({ description: 'Read my profile', match: { method: 'GET', path: '/customers/me' }, response: SIGNED_IN_CUSTOMER }),
  },
});

Given.Fact('the customer is a premium customer').applyIn(profiles.readProfile, (readProfile) => readProfile.merges({ roles: ['premium'] }));
Given.Fact('the customer lives in {country:string}').applyIn(profiles.readProfile, (readProfile, { country }) => readProfile.merges({ country }));
```

The merge is deep for objects and **replaces an array**: `merges({ roles: ['premium'] })` leaves one role.
Adding an element stays written with `prev`: `succeeds((prev) => ({ ...prev, roles: [...prev.roles, 'premium'] }))`.
A field left `undefined` keeps the base's value. `merges` follows `whenParams` like `succeeds`, and
`whenBody` too. Each use starts from a copy of the base: a touch that changes `prev` never reaches the next
scenario. Without `response`, nothing changes: `succeeds()` answers no body and `prev` is `undefined` the first time.

**A whole external API down.** `unavailable()` and `failsWith(status, body?)` on a `Systems.ExternalAPI` set the
error on every operation its declaration lists — those added later included, which a list written in the step
would forget:

```ts
Given.Fact('inventory is unavailable').applyIn(inventory, (api) => api.unavailable());
```

The report counts the failure tested only for the operations the run saw the act call: those become the system down
for each use case that depends on it. These mocks are not stubs the act must call: no "stub never called" warning
comes of the operations the act does not need. When the act met none of them, or never called an operation put down
on its own, the run reports a failure never met: it proves nothing and does not count as tested.

### Check an outgoing call or a mail

A command of an external API is a call, checked by `.requested`; an operation of a `Mailbox` is a message, checked
by `.sent`. Without a callback, the verb checks that at least one call reached the operation. With one, the
callback receives the **calls** of the act, then the phrase's values, and says what it compares:

```ts
import { Then, within } from '@semantic-cucumber/cucumber';

Then.Fact('the product {sku:string} is indexed').requested(searchIndex.indexProduct, (calls, { sku }) =>
  calls.should.contain({ path: { sku } }));

Then.Fact('an order confirmation mail for the order {orderId:string} is sent to {to:string}')
  .sent(mailbox.orderConfirmed, within('15s'), (mails, { orderId, to }) =>
    mails.should.contain({ body: { recipient: to, fields: { orderId } } }));

Then.Fact('inventory is asked to release {quantity:int} {sku:string} of the order {orderId:string}')
  .requested(inventory.releaseStock, (calls, { quantity, sku, orderId }) =>
    calls.where({ body: { quantity, sku, orderId } }).should.haveCount(1));
```

Each call is a `ReceivedCall`, its parts kept apart so that you can see where a value comes from:

| field | holds |
|---|---|
| `path` | the route parameters, decoded: named as the operation declares them, valued as text |
| `query` | the declared query parameters the call carries, as text |
| `body` | the body, decoded by the rule below |
| `request` | the `RecordedRequest` as recorded: its headers, its exact text (`bodyText`) |

- `path` and `query` hold text, as in the URL: `"007"` and `7` are two identifiers. A `{…:int}` compared to a
  route parameter does not compile; write the conversion, `{ path: { orderId: String(orderId) } }`. An identifier
  in a phrase is usually a `{…:string}`, and there is nothing to write.
- `body` holds the decoded values, compared typed: a `{quantity:int}` is `2`, and a body that sends
  `"quantity": "2"` fails. While the operation does not declare the type of its body, `body` is `unknown`:
  `calls.should.contain({ body: { … } })` compiles, but reading inside it (`items`, a `map`) takes an `as`.
- To compare with a DataTable, project the calls in the callback, in plain JavaScript:

  ```ts
  (calls, { orderId, table }) => {
    calls.map(({ body }) => body).should.containExactly(table);
    calls.should.allMatch({ body: { orderId } });
  }
  ```

- A count is `calls.where(subset).should.haveCount(n)`; an absence is `.not.requested` or `.not.sent`, which say when
  to read it.
- `within('5s')` (3rd position) waits for the call over the window — useful when the call leaves after
  the act. A query is read the same way: its calls carry `path` and `query`.
- On a topic or a push channel, `.sent` gives the decoded messages, not calls.

When the verb finds no call, or the callback's assertion fails on an empty list, the failure adds the calls that
reached the route with another body, typically a mail service with one route and one operation per kind of mail:

```
"Send a back-in-stock mail" was not requested during this When.
1 call(s) reached the route without matching the expected body:
  POST /mail/send
  expected: [{"kind":"back-in-stock"}]
  received: {"kind":"order-confirmed", …}
```

`request` is the call as recorded:

```ts
interface RecordedRequest {
  readonly url: string;            // path and query string, as WireMock received them; under a mount point, the route the operations match
  readonly calledUrl?: string;     // under a mount point, the address the application called
  readonly method: string;
  readonly body: unknown;          // already decoded (rule below): never parse it by hand
  readonly bodyText: string;       // the body exactly as it left, for a comparison to the byte
  readonly headers: Readonly<Record<string, string>>; // names in lowercase, {} when the journal has none
  readonly responseStatus?: number; // what the mock answered, when the journal carries it
  readonly responseBody?: unknown;  // decoded by the same rule
  readonly responseBodyText?: string;
  readonly host?: string;          // the Host header: which service the call was meant for
  readonly matched?: boolean;      // whether a mapping answered it…
  readonly servedBy?: { readonly id: string; readonly name?: string }; // …and which one
}
```

`headers` gives the code every header the call carried, a token included. When the call is serialized, as a failed
check does in its message, a header under a sensitive name (`authorization`, `proxy-authorization`, `cookie`, a
name ending in `token`…) comes out as `<redacted>`, by the rule that masks the rest of the run and that `secrets` in
`semantic-cucumber.json` adjusts. A secret under a neutral name that `secrets.mask` does not declare stays readable,
and so does the Gherkin text.

`body` and `responseBody` are decoded by one rule, the one a DocString passed to a step follows:

- a JSON `Content-Type` (`application/json`, `*+json`): decoded. A body announced as JSON that is not JSON
  fails the step that reads `body`, with "The body is announced as application/json, but it is not JSON: …";
- another declared type (`text/*`, XML, a form): the text;
- no type declared: JSON when it parses, the text otherwise;
- an empty body: `undefined`.

A header compares in the callback like any other field (`request.headers`, names in lowercase); `match: { headers }`
on the operation is only a condition for the stub to answer, with an exact value. A value derived from the actor
reads the same way:

```ts
Then.Fact('the {customer} receives the order confirmation').sent(mailbox.orderConfirmed, (mails, { customer }) =>
  mails.should.contain({ body: { to: customer.email } }));
```

The bound operation also offers `requests()` and `callOf(request)` for use inside your own callbacks.

---

## 12. Checks: `should`

The callback of a check receives what the verb observed, read-only, and each part of it carries `should`: the list,
each of its elements and each object inside them. A check **runs** at once and throws when it fails, so it is called
in the callback, on what the callback received. What is observed is named by the verb, and what you expect of it by the
check. Whether a page element is shown is checked by `.shown(element)` and `.not.shown(element)`. Outside a page, a verb
written without a callback passes when a mail or a row is there, and its negation when none is.

```ts
// on a list
list.should.contain(expected: element | list | DataTable)      // at least one carries it; a list: each has its own, extras allowed
list.should.containExactly(expected: list | DataTable)         // each has its own, no extra, any order
list.should.containExactlyInOrder(expected: list | DataTable)  // each has its own, no extra, in the order of the list
list.should.allMatch(subset)                                    // every element carries it; an empty list fails
list.should.haveCount(n)
list.should.haveAtLeast(n)                                      // n is 1 or more
list.should.beEmpty()
list.where(subset)                                              // the elements that carry it, still observed
// on one object: a row, a call, a part of a body
object.should.match(subset)                                     // it carries these fields
object.should.equal(whole)                                      // it carries these fields and no other, at any depth
// on both
observed.should.satisfy((seen) => { … })                        // fails when the function throws
```

- **A check of the other nature fails**, naming what was read and the check that asks the same of it:
  `should.contain failed on db:orders.created, [0]. One object was read there, and contain verifies a list. On one
  object, use match.`

- **The states of an element** are checked on the element itself, which the callback of a `.shown` reads when the
  element is a `UI.components.button`, `link`, `textbox`, `checkbox` or `radioGroup`, as in
  `.shown(CartPage.checkOut, within('5s'), (button) => button.should.beDisabled())`. Its `should` carries `match`, `equal`
  and `satisfy`, and the checks of its kind.

  | Element | Checks |
  |---|---|
  | button | `beEnabled()`, `beDisabled()` |
  | text field | `beEnabled()`, `beDisabled()`, `beInvalid(message?)` |
  | checkbox, switch | `beEnabled()`, `beDisabled()`, `beChecked()`, `beUnchecked()` |
  | radio group | `beEnabled()`, `beDisabled()`, `haveChosen(valueOrName)` |
  | link | none of its own |

  The library runs the callback again within the budget. A failure names the check, the element by the string its
  page declared it with, else by its description or its key in the page, and what was read:
  `should.beDisabled failed on "Check out". It is enabled.` `beInvalid` checks the invalid state first, then the
  message, compared as a whole, and a field the page links no message to fails with the ways to link one. A box read
  `'mixed'`, partly ticked, fails both `beChecked` and `beUnchecked`. `haveChosen` finds the radio of that value, else
  of that name, as `actor.choose` does, and a choice no radio of the group has fails with the list of its radios. A
  check of a state the element cannot be in does not compile. An element whose reading you replaced with `data` or
  `fields` keeps the checks of the states that reading still gives. See [front.md](front.md).

- **The argument of `contain`** is an **element** (an object or a value: at least one observed element
  carries it) or a **list**: an array, the step's DataTable passed as it is, a DocString decoded into an array.
  Each element of a list has an observed element of its own, paired one to one; observed elements no element
  asks for are allowed. An element that is itself an array is written wrapped, `[[…]]`. **`containExactly`** takes
  the same list and allows no extra element, in any order; two identical expected elements need two observed ones.

  ```ts
  Then.Fact('the following order is recorded:').createdIn(ordersDb.tables.orders, (created, { table }) =>
    created.should.contain(table));

  // observed [{ sku: 'p-2', binCode: 'b-2', id: 8 }, { sku: 'p-1', binCode: 'b-1', id: 7 }]: passes
  stock.should.containExactly([{ sku: 'p-1', binCode: 'b-1' }, { sku: 'p-2', binCode: 'b-2' }]);
  ```

- **A value written in code** is a **deep subset**, strict: objects are partial at any depth, scalars compare with
  `===`, so `'2'` is not `2`. This holds for `contain`, `containExactly`, `containExactlyInOrder`, `allMatch`,
  `match` and `where`. `equal` compares by the same rule, except that an object is no longer partial. Only a plain
  object is partial. A `Date` or a `Buffer` is compared whole, a date
  by its instant to the millisecond. An instant of the scenario (an `{instant}`, or `now()`) is compared as a cell
  is, within a second, and `now` as a date written between the start of the first `When` and the check. `.orLater()` and `.orEarlier()` give its
  bounds: `updated.should.contain({ after: { id: orderId, refundedAt: placedAt.orLater() } })`. `equal` takes an
  instant and refuses a bound, which is a rule. In a `Then`, a date a `Given` set more than a second before the `When`
  therefore does not match `now` nor `just now`. A mock filtered on its body (`whenBody`) refuses an instant, since it
  compares the body as it is written. A regular expression expected where a text was read is matched by that text,
  as in `{ id: /^o-\d+$/ }`. It is not anchored, and a number or an absent field does not match it. In a failure message, a date shows as `Date(…Z)`, apart from its ISO text.
- **A row updated** is a `{ before, after }` pair, each side a deep subset:
  `updated.should.contain({ before: { status: 'PENDING' }, after: { status: 'PAID' } })`.
- **A DataTable cell** is read towards the observed value it faces, element by element: `2` against a number is a
  number, `true` against a boolean is a boolean, a JSON cell against an object is that object (key order does not
  matter). `<null>` means NULL or absent, `<any>` means any value. **An empty cell only matches `''`**: write
  `<any>` for "whatever is there", `<null>` for "nothing".
- **A timestamp** (a `Date`, or an ISO string) against `now` passes when it was set between the start of the first
  `When` and the read. Against `3 days ago` or `in 2 hours` (`a` to `twelve` spelled out are accepted), it is
  compared to the scenario's clock, the one `{instant}` reads, to the second. `just now` is read as `now`. A number is never read as
  milliseconds. A date written as text without a time zone (`2026-03-01 10:00:00`) matches no such cell, since it
  names an instant only on the machine that wrote it. The failure message gives the reason and the ways out. The
  service can write its dates with their zone (`…Z`, `+01:00`), or the callback of the `Then` can turn the value into
  a `Date`. Against a duration, the message offers a third, a fixed date written in the `Given` and the same in the
  `Then`. A cell that writes the exact date is compared as text, so it never matches an observed `Date`. To check an
  exact instant, give a `Date` in the callback. A SQL column without time zone reaches the `Then` as a `Date`,
  read in UTC by the built-in engines, and the service must write it in UTC too.

  ```gherkin
  Then the following order is recorded:
    | customer        | status    | placed_at |
    | alice@shop.test | CONFIRMED | now       |
  ```

- **An array in the expected value lists all its elements**, paired one to one in any order, each element partial:
  `{ roles: ['admin'] }` fails against `{ roles: ['admin', 'support'] }`. The order of the observed elements is
  checked by `containExactlyInOrder`, or one element by its position, `rows[0].should.match({ sku: 'p-1' })`.
- **`contain` is typed by the observed value**: a field the observed value does not carry does not
  compile; a leaf widens to its primitive (the value comes from the phrase); an `unknown` observed value
  accepts anything. It serves a response body (`Then.Result`) as well as a published event payload.
- **On failure**, the message names the check, what was read and where in it, then the difference:
  `should.match failed on db:orders.created, [2]. It differs on — status: …`. A list names the missing elements, the
  unexpected ones (`containExactly`), and for each missing one the
  closest observed element and the fields they differ on (`the closest to {…} differs on — binCode: expected "b-X"
  ≠ observed "b-2"`). Pass the DataTable itself, not `table.hashes()`: the hashes are text, compared as code, and
  `"2" (text) vs 2 (number)` says so.
- **`allMatch`** says what all observed elements share; `containExactly` says which ones are there. An empty list
  fails `allMatch`: otherwise the step would pass with nothing having happened.
- **A callback that verifies nothing fails**, whatever the verb, `Then.Result(…).of(…)` and the keys of the browser
  included: `db:orders.created was observed, and nothing was verified. Call .should on what was observed, or remove
  the callback to check the presence alone.` Where no form stands without a callback, a `.holdsIn` or a
  `Then.Result`, the message only asks for the check. The filter of a `.not.<verb>` returns a selection and is not refused,
  nor is a callback handed a reading that carries no `should`.
- **A check of what changed without a callback** asserts presence alone, at least one element. A DataTable or a
  DocString the step carries is compared in the callback; left unread, the step is refused at run time
  ([§8](#check-what-changed)).
- **`.shown(element)` / `.not.shown(element)` without a callback** answer "is it shown?", not "what does it show?". On
  a page, the reading holds only the elements the browser displays, and a `within` reads again on each round.
  `.not.shown` passes when none is displayed. A button, a link, a text field, a checkbox and a radio group are read as
  one element, so `.shown` fails when several are on screen, with or without a callback. See [front.md](front.md).
- **An absence** is the negation of the verb: `Then.Fact('no mail is sent').not.sent(mailbox, throughout('3s'))`.

---

## 13. Ways of doing: `.via`

One step, several paths, the same result. The **default** way is named in 2nd position of
`When.ActorPerforms` (a literal label); each other way is added with `.via(label, callback)`:

```ts
When.ActorPerforms('{customer} orders {quantity:int} unit(s) of {sku:string}', 'the current route',
  ({ customer, quantity, sku }) => customer.performs(placeOrder.by('current'), { sku, quantity }),
).via('the legacy route', ({ customer, quantity, sku }) =>
  customer.performs(placeOrder.by('legacy'), { sku, quantity }));
```

- **Writing rule.** The ways of an action are **interchangeable in every context where the action is
  available**. A way that makes no sense in some context is a different action, to be named by a different
  phrase — never a silent fallback.
- A way receives **what the default way receives**: the same object. Refused at
  declaration: `.via` without a named default way; an empty or non-string label; a duplicate label
  (including the default's); a label containing `· via`; a way that is not a function; a way expecting
  more arguments than the phrase provides. `.via` outside `When` throws.
- **On a back end**, another way is often another endpoint of the **same** use case: a named trigger chosen by
  the way (`.via('the legacy route', … placeOrder.by('legacy'))`) — never a second use case, which the report
  would count apart. The way's replay covers its trigger's cases.

**How the ways are played.** Only [`semantic-cucumber run`](#run) plays the other ways; elsewhere, only the
default way runs. `run` marks the suite it plays, so a run started otherwise, by `cucumber-js` for instance, is known
to be played outside `run`. The report then shows each other way as not played because of the command, with how to
play it, and the library counts them at the end of the run. The plan is set in [`semantic-cucumber.json`](#16-semantic-cucumberjson) by `"ways"`:

| plan | what runs |
|---|---|
| `"coverage"` (default) | the default way everywhere, and each other way **once more**, in the first scenario of the suite (by file, then line) that uses the step |
| `"exhaustive"` | each other way in every scenario that uses the step: `1 + Σ(ways − 1)` runs per scenario, never the cross product |

Before the run, `run` loads your support code once so Cucumber's own matching decides which scenarios use
the step, then adds to the **same** run a copy of the feature per variant where only the scenario name
changes (`<name> · via <label>`). A way that fails in its scenario is a failure. A variant in which no step
played its way fails too. A label shared by two steps of one scenario is a single way.

The report and its home count a scenario once, whatever its variants and stacks: green only when each of its
executions passed. The executions are counted apart: "96 of 96 scenarios green. 102 executions, 6 of them through
another way."

The report shows a "Ways of doing" panel in the summary and a "Ways" line above each use case.

---

## 14. Language

The report, the console and the CLI are available in English and French. The language is chosen by the
`SEMANTIC_CUCUMBER_LOCALE` environment variable (a one-off override), else by your own settings
(`semantic-cucumber config locale fr`), else by the project's `"locale": "en" | "fr"` in
`semantic-cucumber.json` (the team's default), else English (`LANG` is never read). A regional variant (`fr-FR`) counts as its language; an
unsupported language is an error.

`run`, `report` and the formatter open the report in that language. The report embeds every language, and its
gear lets you switch (the choice is remembered by the browser, written to your settings when the report is
served, or forced by `?locale=fr`). Errors thrown by the
library are always in English.

---

## 15. Command line: `semantic-cucumber`

| command | role |
|---|---|
| *(none, or an option first)* | same as `report`; outside any project, same as `projects` |
| `run [paths]` | turnkey: raises the environment, runs the tests in process (all features, or these folders/files), freezes `reports/<project>.model.json`, writes and serves the report |
| `report` | serves the report: home page → `/analyse` or `/execution` |
| `check` | static analysis of the scenarios, as text, without running anything |
| `init` | interactive set-up of a new suite, or, when steps already import `@cucumber/cucumber`, hooks into that suite: `init.ts` from its variables, its commands patched, its steps attached |
| `generate <use-case\|system\|table\|page> [name]` | writes a declaration in `semantics/` and, for a new actor or a page, registers it in `init.ts` |
| `holes <application> [--json]` | what no test of an application plays yet, arrow by arrow of its map: an event emitted with no tested receiver, a route called that the called service's tests never play, a route called that the called service's last run could not measure (no `baseUrl` given to `back()`, or a partial run), with why, a route played for a service actor with no tested caller; first, when the services are not all read on one branch, the branch of each (`branches` in JSON), since a hole may come from that gap; `--json` for a skill or a script to read; starts the server when none runs |
| `server [stop]` | the one server of all your projects: which runs, on which port, serving what; `stop` stops it (below) |
| `env down` | stops at once the environment `run --reuse-env` kept (below) |
| `config [<key> <value>]` | shows your own settings (language, port of the served report), or sets one (below) |
| `projects [open <number\|name>]` | lists your projects, the most recently used first, or opens the last report of one (below) |
| `history backfill [--since <days>]` | rebuilds the curves of the project's home over the last days (90 by default), the analysis replayed on one commit a day (below) |
| `history publish` | sends the results of the project's application — or of the project alone — to the repository it declares (`hub`, below) |
| `history collect --into <group>/<repository> [<folders>]` | in the last job of a project's pipeline, or the results workflow on GitHub: publishes the results the earlier jobs left as artifacts — the stores under the folders given, or the job's own — to the results repository |

**Migration tools**, run once while a suite is being migrated:

| command | role |
|---|---|
| `migrate-expressions` | rewrites the steps' regular expressions as Cucumber expressions, once confirmed (below) |

`semantic-cucumber --help` lists the commands a user meets, grouped by what they are for. `semantic-cucumber
<command> --help` prints that command's own help: how to type it, what it does, and each option it reads. A command
kept for maintainers (`analyse`, `serve`, `model`, `link`, `matrix`, `branches`, `types`, `attach`, `detach`) has no
help of its own, and `--help` after it prints the list of the commands.

### Options

| option | applies to | meaning |
|---|---|---|
| `--root <dir>` | `init`, `run`, `check`, `report`, `generate`, `history`, `migrate-expressions` | project / integration tests root (default: current directory) |
| `--features <dir>` | `check`, `report`, `history backfill` | `.feature` folder (default: every `.feature` file under the root). `run` does not read it: Cucumber plays what the suite's configuration names, or `features/` without one |
| `--steps <dir>` | `check`, `report`, `history backfill` | step definitions folder (default: the `--features` one, else the whole root). `run` does not read it: Cucumber loads what the suite's configuration names, or `semantics/` and `steps/` without one |
| `--reports <dir>` | `run`, `report`, `check`, `history` | folder of the run trace (default: `reports`); `reports/semantic` for the partial run `test:integration:semantic` writes |
| `--open` | `run`, `report` | opens the page in the browser |
| `--stack <a,b>` | `run` | the stacks to play, combined ([§17](#17-stacks-one-suite-several-engines)) |
| `--stack all` | `run` | plays each entry of `matrix` (each stack alone by default), one run each, in one report |
| `--no-serve` | `run` | writes the report without serving it, and the command ends — the default under CI or outside a terminal |
| `--reuse-env` | `run` | keeps the environment for the next runs, and reuses it when it is the right one; stopped after 10 minutes without a run; ignored under CI |
| `--fresh` | `run --reuse-env` | starts a new environment, even when the kept one is the right one |
| `--serve` | `run` | serves the report even under CI or outside a terminal |
| `--port <n>` | `report`, `run`, `holes`, `server` | the port of the served report: over your setting (`config port`), default 4242; the next free one if taken, said in the console |
| `--tags <expr>` | `run` | plays only the scenarios this tag expression selects, on top of the stacks' own filters |
| `--profile <a,b>` | `run` | the Cucumber profiles of the suite's configuration to read, beside the default one |
| `--all-scenarios` | `run` | plays the stacks without their tag filters, to tell which scenarios already pass on a stack they are not tagged for ([§17](#17-stacks-one-suite-several-engines)) |
| `--analyse` | `report` | opens the analysis directly (skips the home page) |
| `--execution` | `report` | opens the last execution directly |
| `--out <file>` | `report` | writes a static page instead of serving it; resolved from the current directory, its folder created |
| `--from-run <file>` | `report` | with `--out`, the run trace the written page shows (default: `reports/semantic-exec.json`) |
| `--http-routes <file\|url>` | `run`, `report`, `history backfill` | the application's routes for HTTP coverage: a tsoa `routes.ts`, an OpenAPI document in JSON or YAML (recognised by its content, whatever its name), or the URL where the running application serves it (`run` reads it once the application is healthy and keeps it in `reports/served-routes.json`, which `report` and the server read later). Without it nor `httpRoutes`, the usual files at the root of the project are tried, the router first: `src/routes.ts`, then `openapi`/`swagger` `.json`/`.yaml`/`.yml` at the root or under `docs/`, then `dist/swagger.json`. The console always says the inventory read, or why there is none. A router carries no API tag: its routes take those of an OpenAPI document of the project, `{id}` and `:id` being one parameter. The routes of a domain of `features/` are all those of its tags, tested or not: the tag of the same name (case, dashes and underscores ignored), or those `domainTags` declares in `semantic-cucumber.json` (`{ "domainTags": { "promotions": ["summer-sale"] } }`); a domain without a tag shows a dash, with a tooltip naming the tags its use cases call; the routes its use cases call under the tag of another domain stay counted under that domain, and the home and `check` name them (`check` reads `httpRoutes` or the usual files, not `--http-routes` nor `--http-exclude`); on the page the server serves, *Associate a tag* writes the choice into `domainTags`, on one line, for you to commit. With a run, each route no use case attaches is told *called* by a `When` (a scenario not migrated yet tests it) or *never called*: the library listens to the requests the test process sends to `back({ baseUrl })`, whatever the client; a call made in a `Given` does not count |
| `--http-exclude <patterns>` | `run`, `report`, `history backfill` | route patterns to exclude, comma-separated |
| `--strict` | `check` | exit code 1 if a finding is reported |
| `--tests <dir>` | `init` (existing suite) | the integration tests folder (asked, or detected) |
| `--base-url <url>` | `init` (existing suite), `generate` | the application's URL; also `--database-url`, `--broker-url`, `--mock-url`, `--cache-url` (asked, or read from the suite's variables) |
| `--dry-run` | `init` (existing suite), `generate`, `migrate-expressions` | shows the changes without writing anything |
| `--since <days>` | `history backfill` | the number of days to rebuild (default: 90) |
| `--into <group>/<repository>` | `history collect` | the results repository the last job of a pipeline publishes to; the folders given after it are where the earlier jobs' results are looked for, the job's own by default |
| `--unset` | `config` | removes the setting from the file |
| `--description`, `--name`, `--route`, `--access`, `--kind`, `--event`, `--new-event`, `--page`, `--family`, `--with-behaviour`, `--mount-path`, `--db`, `--store`, `--domain`, `--infra` | `generate` | the declaration to write, form by form: see [`generate`](#generate) below |
| `--yes` | `migrate-expressions` | writes without asking — required outside a terminal, where without it nothing is written and the command exits with 1 |

Each command reads its own options, and refuses any other before starting anything, exit code 1. An option no
command reads is unknown, with the closest known one when there is one (`Unknown option: --strcit` / `Did you mean
--strict?`). An option another command reads names the commands it serves (`--dry-run is not an option of run.` /
`It serves: init, generate, migrate-expressions, attach, detach.`): `run --dry-run` used to play the whole suite.
`--fresh` is refused without `--reuse-env`, a short option other than `-h` as unknown, and an option that takes a
value when none follows it (`--tags needs a value.`): `run --tags`, at the end of a line or before `--no-serve`, used to
play the whole suite. A refusal ends on where to read more: `semantic-cucumber run --help shows the description and options of run.` for a command the help shows, `semantic-cucumber --help lists the commands.` otherwise. The help of a command
and the options it accepts come from the same command (`entry-points/cli/dispatch/cli-command.ts`): a test checks
that each lists the other's options.

**Colour.** In a terminal, a line that opens on ✖ is red, on ⚠ yellow, on ✔ green. Into a pipe, a file or CI the
output stays plain text; `NO_COLOR` turns colour off, `FORCE_COLOR` turns it on.

### `migrate-expressions`

The semantic operations take Cucumber expressions only. This codemod rewrites the step definitions
written with a regular expression literal (`Given(/^…$/, …)`) whose meaning an expression keeps:

| regular expression | expression |
|---|---|
| `"([^"]*)"`, `"(.*)"` (or single quotes) | `{string}` |
| `(\d+)`, `(-?\d+)` | `{int}` — the callback now receives a **number** |
| `(.*)` | `{}` |
| `items?`, `(?:out)?` | `item(s)`, `(out)` |
| `(?:is\|are)` around a whole word | `is/are` |
| `\.`, `\$`, `\(`… | the character itself, escaped where an expression gives it a meaning |

Anything else stays as it is, with the reason: a regex without both anchors (it matches part of a step,
an expression the whole step), a flag, a capturing alternation (`(GET|POST)`, which needs a parameter
type of its own), a class (`(\w+)`, `([^"]+)`). It shows every step, before → after, marks the `{int}`
callbacks to check, then asks once whether to write them all; outside a terminal it writes only with
`--yes`.

### `run`

The turnkey command. In order:

1. runs `env.up` from [`semantic-cucumber.json`](#16-semantic-cucumberjson), its output in `reports/env.log` (with
   `env.down`'s), kept out of the console;
2. starts `env.start` (a command that does not return, such as a dev server) in the background, in its own
   process group, with its output in `reports/env-start.log`;
3. waits for `env.health` to answer 2xx (at most `env.healthTimeoutSeconds`, 180 by default), and fails
   immediately if `start` dies;
4. runs the tests **in process** (no `.bin` to resolve);
5. tears down — `start` and its subprocesses, then `env.down` — including on Ctrl-C (SIGINT/SIGTERM, exit
   code 130). A signal also stops the report server.

**When the environment does not come up**, `run` says where it stopped (`up`, `start`, the health check), then:
the last meaningful lines of that step's log; the `node` the commands found, the command, the log's path; and,
for a case it recognises, the likely cause and what to do — a Node version the application refuses, a port
already taken (and by which process), Docker not running, a port held by a container, an image that cannot be
pulled, missing dependencies, a native module built for another Node, out of memory, an application that does
not compile, a health URL that never answered or never answered 2xx. An unknown case is not guessed at: the
log's end says the rest. A run started from the report's page shows the same, and links to the whole log.

Started from the page, a run shows a progress bar: one segment per phase (start, scenarios, teardown), sized by
how long each took in the last runs (the median of the last five, per stack, kept in `reports/.run-timings.json`),
with the time left. The scenarios advance as each one finishes, weighted by how long it took last time. On a first
run there is nothing to estimate from: the start only pulses and no time left is shown. A start much longer than
usual says so while it goes on; a failure stops the bar where the run stopped.

A run started from the page inherits **the server's environment** — its `node`, its `PATH` — not the one of the
terminal you work in: start the server (`semantic-cucumber report`) from a terminal at the right Node version.

Without `env`, `run` assumes the environment is already up. The library knows nothing of Docker: it runs
what your configuration declares. Node.js must match the ABI of your native modules (Kafka).

**Your Cucumber configuration is kept.** A suite with a `cucumber.{js,cjs,mjs,json,yaml,yml}` file keeps it,
and `run` only adds the report. The file is looked for in the integration tests root, then in each folder up to
the project root (the nearest `package.json`), where `cucumber-js` itself reads it; the closest wins, and its
paths are read from the project directory. A report formatter the suite already declares is dropped in favour of
the run's own. A configuration above the project, at a monorepo's root, is **not** read: it describes another suite.

**Without a configuration**, `run` uses the convention: `features/**/*.feature`, then `semantics/**/!(*.test).ts`
(every file but the test files: an engine keeps its contract test beside it, run by Vitest; `check` names a
command of the project that would load them) and `steps/**/*.ts` under the integration tests root (guessed as `test/integration` when not given;
see [project-structure.md](project-structure.md)). TypeScript is loaded with `ts-node/register` if the
project has it and its steps are not ES modules (`"type": "module"`), otherwise as ES modules; TypeScript steps without a loader use `tsx` if the project has
it, otherwise an error tells you what to install. If no `.feature` is found, `run` fails loudly.

**Playing part of the suite.** `semantic-cucumber run features/ordering` (folders or `.feature` files, read
from where you type the command, then from the integration tests root) plays only those, instead of the
suite's paths. A feature may name lines, as Cucumber reads them: `run features/ordering/cart.feature:12:30`
plays the scenarios (or example rows) at those lines. A path that exists in neither is refused before anything
starts. The run says how much of the suite it plays (`Paths features/ordering: 3 scenarios of 16.`), and leaves
the frozen model of the whole suite as it was: a run narrowed by paths or by `--tags` is partial, and its model
would replace the suite's with part of it. Given a reports folder of its own (`--reports reports/ide`, as the VS Code
extension does), a partial run writes its model there: what the scenarios it played did. A partial run adds no
point to the project's history, wherever it writes, and leaves the run the projects list, the application's map and
its home show: they keep reading the last full run. Only for a project that has no other run does a partial one take
its place, and the map says so on the service's box (`partial run`). A stack's own `tags` are the suite as that stack
declares it, not a partial run.

**Nothing to play.** Paths and tag filters are applied before the environment is raised: when they leave no
scenario, `run` says so and exits with 1, without raising or writing anything.

**Cucumber's own options.** `--profile ci` reads that profile of the suite's configuration as well as the
default one, as `cucumber-js --profile` would; several are separated by commas, and a matrix hands them to each
stack's run. The profiles live in that configuration file; without one, `--profile` is refused rather than dropped. Under `--retry`, a scenario played again is judged by its last attempt. The parallel mode is refused
before anything starts: the library observes the steps in the process that plays them, and parallel workers would
leave a report with nothing measured; under plain `cucumber-js`, the run ends with a recommendation of `run` and the list of what it did not do. To
spread a long suite, split it across CI jobs with paths or `--tags`. The library writes its own report, not a
JUnit file: declare Cucumber's `junit:reports/junit.xml` formatter in the configuration, or in a profile, and
`run` keeps it. The library runs on Node 22 or later, on Linux, macOS and Windows.

**On Windows.** The command line runs in PowerShell or `cmd`, paths with spaces or accents included. Four
differences remain. A command started by `env.start` is stopped at once, with what it started (`taskkill /T /F`):
Windows gives no way to ask a console program in another console to stop, so it has no time to clean up. Some
messages still print relative paths with `\`. npm runs its scripts with `cmd`, where `VAR=value command` sets
nothing: declare the variables in `env.vars`, or use `cross-env`. The VS Code extension is not verified on Windows
yet: in a file with Windows line endings (CRLF), a hint at the end of a line may sit one character off, and a
definition it writes may mix line endings.

**A kept environment.** `run --reuse-env` starts the environment and leaves it standing; the next runs reuse it
when it is the right one: started by the library, for the same project and stack, with the same configuration
(compose files, `env`, stack variables) and the same application code (the commit and every change outside the
tests and the reports), and still answering. Otherwise the run says why, stops it and starts its own. It stops
after 10 minutes without a run, or at once with `semantic-cucumber env down`. One environment at a time on the
machine: a run stops the one another project kept. The library names the compose project after the project
(`COMPOSE_PROJECT_NAME`, unless exported or set by `name:` in the compose file), so that two suites in folders named
alike no longer share containers. A kept database keeps what no view resets between runs: `--fresh` starts anew.
Under CI the flag is ignored.

**Outputs.** The report is written to `reports/semantic-report.html` **and**, in an interactive terminal, served (the
URL is printed). Under CI (`CI` set) or when the output is not a terminal, it is written only and the command
ends with the run's exit code, even if the suite leaves a connection open (as `cucumber-js --exit` does);
`--no-serve` and `--serve` force either behaviour. The run
trace goes to `reports/semantic-exec.json`; a frozen model goes to `reports/<project>.model.json` (`@a/b`
becomes `a-b`). The application no longer needs to run to read the report.
**The end of the output** comes after the teardown, in sections: the coverage, the dependencies never put down,
where the report's files are, then the verdict and, alone on the last line, the one link to the report — the served
URL when served, the file otherwise:

```
Environment down.

Coverage
  Cases written: 9 of 15 (60%), over 4 use cases.
  6 cases missing in 3 use cases:
    Cancel an order                  2 missing: forbidden, resource unavailable
    Hide an order from the history   2 missing: unauthenticated, resource unavailable
    Refund an order                  2 missing: unauthenticated, resource unavailable

Never tested with a dependency down
  Cancel an order                  inventory:reservations
  Refund an order                  payments:refunds

Report
  Model: reports/demo-shop-orders.model.json

✔ 17 scenarios passed
Your report: http://localhost:4242/projects/demo-shop-orders/
```

A run that fails says `✖ 2 failed, 1 undefined, of 14 scenarios`. The mark follows Cucumber's rule, the one that sets the
exit code: a failed, undefined or ambiguous scenario fails the run, a scenario to do fails it in strict mode (Cucumber's
default), a skipped one never does (`✔ 11 scenarios passed, 1 skipped`). One whose hook failed before any scenario says
`✖ the run failed outside its scenarios`, with Cucumber's failed hooks above it; one that cannot start ends on the
reason, and its cause (a browser that did not launch, say). Above,
each failure lists the suite's steps and its error with the suite's own frames, paths read from where you typed the
command: the library's frames are left out, and a hook shows only when it is what failed (a suite with its own Cucumber configuration keeps its own
formatters).
The coverage says the cases **written** (what the scenarios
cover, whatever this run played), then each use case with the cases it misses, by name, the largest gaps first, one
line per trigger ending with `by “x”` (a case of a screen included, named without an HTTP code) — five use cases at
most, the report holds the rest —, then the effects that no effect phrase checks (for example `.createdIn` or `.updatedIn`), with under them how many of these scenarios read the effect with a state phrase, in a scenario that passed (a failed
one skipped the phrase that would check it) — only fully migrated scenarios are judged there: one that still has plain
Cucumber steps may check its effects through them, the line says so rather than counting them —, the mocks a passed scenario posed and its act never called, the queries a scenario called without a stub to answer them, the failures a scenario posed and its act never met, the declared systems no
phrase measures, and the regex groups a parameter type converts, one line each, the report holding the detail. A
dependency never put down is a system the scenarios of a use case declare by their stubs (an external API, a mail
box) that no scenario made fail: what the use case does when it breaks is never seen. A scenario counts once in these
lines, its ways of doing together, and a gap that only some of its ways showed names them after it, `(via …)`. Only
the executions of the reference stack are read, as in the report. A run played outside `run` adds a line counting the
ways of doing declared by `.via` it never played, since only `run` plays them. The project's own `cucumber-js` prints them too, through the `execution-report` formatter; without it, the
test process prints each of them in full once the scenarios are played.

### `report`

Serves the project on **one server shared by all your projects** (port 4242 by default, see `config`): the
first `report` or `run` starts it **in the background**, and every one — this one too — confides its project
to it and is done. The server stops by itself after 30 minutes without a reader; `semantic-cucumber server`
tells which runs and what it serves, `semantic-cucumber server stop` stops it. Its output goes to `server.log`,
beside the registry of projects.

**An open tab follows the server.** A page of the server says every few seconds, while visible, which page it
shows: it reloads by itself when the server comes back or changes hands, and when its project has a new run —
from the page, a terminal or a script —, keeping its view; while the server is away, a banner says it waits.
So `report` opens a tab only in a terminal (never under CI, nor from a script or an agent), and not when a tab
already shows the project: that one reloads. A link clicked in the console opens a new tab, which the browser
decides. `run` outside a terminal writes its report, and tells the server running, if any, without starting one.

Each project keeps its own installation of the library. The server serves at the most recent version among
compatible ones — the same major, or before 1.0 the same `0.x` — and a project on a more recent one takes over,
the projects already served kept. A project on an incompatible version gets a server of its own, on the next
free port, and the console says why.
Each project lives under its own path:

| address | page |
|---|---|
| `/` | your projects, each leading to its home page |
| `/projects/<project>/home` | the project's home page, with three tiles — what `report` opens, and where the report's logo leads |
| `/projects/<project>/` | its report: the last run, else the analysis |
| `/projects/<project>/analyse`, `/execution` | pure static analysis; the last run, read from the trace (greyed out when there is no run) |

`--analyse` / `--execution` open that view instead of the home page; `--out <file>` writes a static page (the last run if there is one, the analysis otherwise — the analysis
alone with `--analyse`);
`--from-run <file>` selects the trace of the page `--out` writes, and only works with `--out`. The served page shows
the last complete run, with the partial run played since if there is one, and the first line `report` prints names
that same run.

The served page has a "Run the tests" button: it runs `semantic-cucumber run` in the project's folder, with
the project's own installation of the library and the node that launched it, and streams its output into a
console under the tiles. The trace is read again on every request, so a refresh shows the fresh run.
`run`, in a terminal, hands its report to the same server once the suite is played and its environment torn
down.

Given several model files (`report a.json b.json`), `report` serves a cross-service view: a service
selector, and the links between services when they exist.

#### The Systems view

The Systems view of the Explorer (back-end reports only; a front corpus has no such view) shows **one card per system
any scenario touches**, grouped as Data (databases, caches), External APIs and Messages (bus, mail, push). A card
gives the scenarios touching the system, those that **prepare** it (a mock or a state set before the act), those
that **verify** it (a write, a state change or an absence), whether a **failure is simulated**, and a warning when a
third party is declared but no scenario ever writes to it. Search by name or filter by nature.

Click a card for the scenarios and the role each plays, each one opening its scenario view, and the slices of its
nature: the tables of a database, the reads and writes of an API, the keys of a cache, the messages a bus, mail or
push sees. The tables a scenario prepares through a view's method come from the run (a database the analysis does not
link shows up too); without a run, only the tables a `Given` names and the verified changes appear.

#### The Events view

The Events view of the Explorer shows **one card per event the service receives**, grouped by domain, with a text
filter on the event, its topic or its domain. A card counts the scenarios that receive the event, then the two cases
every event should cover: **nominal** (a `Then` placed after the event checks a change) and **dependency down** (a
dependency of the handler fails); a zero shows the gap. A scenario whose `Then` steps after the event only check that
nothing is done counts as **ignored / rejected**, shown as a badge when it occurs. A `Then` that reads a state
(`.holdsIn`, `.shown`) proves neither a change nor its absence, and a scenario that checks nothing else covers no case. An event no scenario receives is dimmed and
marked *never received*. The view is hidden when the project declares no event.

Click a card for what the event does. First its **reactions**, each with its system and the scenarios that showed it:
a call (`payments` · Charge an order), an event emitted in turn (`bus:orders` → `OrderShipped`), a state change or an
absence; the system opens its card in the Systems view. Under each reaction, every scenario unfolds **the payload that
left** in it, from the run: the message pushed, the event emitted, the call made. Then the **scenarios** that receive the event, each with its
case, or the dependency it makes fail when the model knows it (`payments down`); each opens its
scenario view, and unfolds the **payloads it sent**, from the run, indented and numbered when there are several — so
the payload of the nominal case can be compared with the one of a failure.

#### Linking to a view

Every view of the report has an address, written after the `#` as you navigate: reload the page and the view
stays, Back returns to the previous one, a copied link opens the same view.

```
semantic-report.html#tab=explorer&explore=scenario&scenario=ordering/place-order.feature:12&view=sequence
```

| Key | Values | What it opens |
|---|---|---|
| `tab` | `summary`, `explorer`, `rights` (a front: `summary`, `pages`, `elements`, `scenarios`) | the tab |
| `explore` | `actions`, `systems`, `scenario`, `apis`, `events`, `incomplete` | the view of the Explorer |
| `problem` | a kind of problem (`undefinedStep`, `unassertedEffect`, `uncalledMock`, `noUseCase`, `severalActs`…) | the incomplete scenarios, filtered on it |
| `action` | the use case's name | its sheet |
| `event` | the event's id | the scenarios that receive it |
| `scenario` | `file:line` of the scenario | the scenario |
| `way`, `stack` | a way of doing, a stack | the scenario as that way or stack ran it |
| `view` | `box`, `sequence`, `replay` | the view of the scenario |
| `page`, `pageView` | a route; `elements` or `scenarios` | a page of a front, and its tab |
| `lang` (or `locale`) | `en`, `fr` | the language of the report |
| `embed` | `box`, `sequence`, `replay` | the view alone, to embed (below) |

An unknown key is ignored. An address that names nothing in the report shows the nearest view, and a banner
says so.

To embed one view in another page, give it in the query of an iframe: only the scenario's view is shown, with
no header nor tab. The page works offline, as the report does.

```html
<iframe src="semantic-report.html?embed=replay&scenario=cart/cart.feature:9&lang=fr"></iframe>
```

A scenario the report does not hold, or one without the view asked (a replay needs a run of a front), shows
a message in place of the view.

### `check`

Static analysis, printed as text, without running anything. Each finding says what is wrong, what follows from
it, and what to do (`→`); the roles come first, being what the analysis is for:

```
Checked 44 .feature files: 1,070 steps, 260 definitions.

✔ Roles: every Given sets up, every When acts, every Then checks.

⚠ 5 steps have no definition: Cucumber will report them undefined.
    test/integration/features/ordering/cancel-order.feature:8   the merchandiser cancels every order of the day  ×2
    …
  → Write the missing step definitions.

⚠ 3 regex groups are converted by a parameter type: the step receives that type's value, not the text.
    test/integration/steps/stock.steps.ts:9       groups 1, 2  (\S+) → {action}
    test/integration/steps/ordering.steps.ts:90   group 2      (\S+) → {action}
  → If that is not meant, change the type's regexp, or rewrite the step as a Cucumber expression.

ℹ 156 of 208 scenarios still have steps not migrated: the analysis does not see what those steps do.

From the last run (10/5/26, 2:32 PM, 208 scenarios)

⚠ 11 scenarios set up a stub the service never called, from its setup to the end of the scenario.
    A cancelled order gives its stock back   inventory:reservations:releaseStock
    …
  → Four causes are possible. The application did not take the path that makes this call. It kept the answer in a cache the suite does not reset. In that case, empty an external cache in the reset() of its view, and turn off for the tests a cache kept in the memory of the service. It makes the call after the end of the scenario. The route of the stub is not the one it calls, or the scenario does not need this stub.

⚠ 2 problems: 5 steps without definition, 3 regex groups converted.
Details in the report: semantic-cucumber report
```

What only a run shows comes from the last one, `reports/semantic-exec.json`, dated: the writes no effect phrase checks,
the mocks never called, the queries called without a stub to answer them, the failures never met, the accesses out of an actor's scope, and the successes no scope could judge, with the
resource and why. Each scenario counts once there, its ways of doing together, and a finding that only some of its
ways showed names them after it, `(via …)`. Only the executions of the reference stack are read, as in the report.
A scenario that did not pass, failed or skipped, never reached the phrase that would have checked
its effects: the section says how many were not judged (`⚠ 3 scenarios did not pass: what they changed was not judged.`),
and says the run clean only when every scenario passed. When some executions could not be judged on their effects, the
section and the end of the run say how many of them the finding bears on and name the rules that set the others apart:
a `When` that receives an event, a plain `When` or `Then`, no `When` at all, and on a front anything but a single `When`
that plays a use case. The count is in executions once a way of doing played a scenario again. The partial run `test:integration:semantic` writes
its trace to `reports/semantic/` instead: `check --reports reports/semantic` reads it. Without a run, one line says what a run would add.
These notes, the declared systems no `Then` measures and the scenarios not migrated never count as problems.

`check` exits with 1 when nothing was analysed (no `.feature` found — it tells you how to point at your
scenarios), when it refuses a declaration the run would refuse too (a page route without a leading `/`, a miswritten
`secrets`…), and, with `--strict`, when a problem of the analysis is reported — any of them, never a note of the last
run, which may be stale or absent on a CI machine: the line before the last counts them, or says `✔ No problem in the analysis.` A suite with no semantic step yet is told so, with where to start
(`init`), rather than reported clean. It also names each Cucumber command of the project (npm scripts, and the shell scripts
they call) that loads the steps without `semantics/` — their steps would not compile — with the command that
would.

### Your steps no longer compile

A command that runs your steps without loading `semantics/` fails before any scenario, in TypeScript:

```
error TS2345: Argument of type '"{customer} opens the order"' is not assignable to parameter of type
  '"{customer} opens the order" & { readonly "semantic types not loaded: semantic-cucumber check writes them and names the command that loads semantics/**/!(*.test).ts with the steps": "customer"; }'.
error TS2339: Property 'performs' does not exist on type
  '{ readonly "semantic types not loaded: semantic-cucumber check writes them and names the command that loads semantics/**/!(*.test).ts with the steps": "customer"; }'.
```

The generated file that types your placeholders is compiled only when `semantics/` is loaded with the steps,
and no step imports it. Both errors name what to do and the type left unknown (`"customer"`); the second is a
consequence of the first: the actor is not wrong, its type is not loaded. (Before 0.1.0 the first read
`types not loaded: compile semantics/semantic-types.generated.ts with the steps`, and the second
`… on type 'unknown'`.) Load `semantics/` before the steps (`--require '<tests root>/semantics/**/!(*.test).ts'`, quoted so the shell
does not expand `**`), or run `semantic-cucumber check`: it names each command of the project that forgets it,
with the command that does not.

### `init`

For a suite that starts, in a terminal; in front of a suite that already runs, `init` hooks into it, in a
terminal or not (below).

1. **The map first, no detail**: the suite (detected from its `.feature` files and confirmed), back end or
   front end, the actors (name and kind), the kinds of systems (MySQL, MongoDB, Kafka, external HTTP APIs; on a
   front end, who answers the API), the domains.
2. **Then a grid** domain × kind (MySQL view, MongoDB view, external HTTP API; on a front end, page and
   external API): each cell gets a name, several names separated by commas, or nothing.
3. **The path of each external API** the grid names, once each, after the address of the mocks
   (`<WireMock address>`, or `<application address>` when the browser intercepts the calls). Copy what the test
   configuration adds to that address for the API, or press Enter for none. It goes into the `semantic-cucumber.json` of the
   project, as the [mount point](#mount-points) of that API.
4. **On a front end, the page of each refusal**, for 401, 403 then 404. Give the address the application leads a
   refused user to, or press Enter for none.
5. **A summary** before writing; nothing is written if you decline.

It then writes `init.ts` — each connection read first from the environment (`APP_BASE_URL`,
`DATABASE_URL`, `MONGO_URL`, `BROKER_URL`, `MOCK_BASE_URL`), passwords never written in clear; a MongoDB
database next to a SQL one is named `documents` and its views designate it — and each declaration through
`generate`: database views start **empty** (add tables with `generate table`), external APIs use `create`,
pages get a route derived from their name. Kafka has no cell: its events (`Events.message`) need
judgement. `init` refuses a suite already started.

**Hooking into an existing suite.** When step files import `@cucumber/cucumber`, anywhere in the project, `init`
branches them without asking, in a terminal or a script. `--existing` forces it where `init` does not see the
suite — steps that import Cucumber through a package of your own. It reports the
`.feature` files, the steps folder, the loader and module kind (kept as they are), the `cucumber-js`
commands (npm scripts, and the shell scripts they call) and the environment variables the support files
read. Then it writes `semantics/init.ts`, whose connections read those variables with their defaults
(`${TEST_DB_HOST}`-style templates, proposed from the names: `*BASE_URL`, `*DB_HOST`/`PORT`/`USER`/
`PASSWORD`/`NAME`, `DATABASE_URL`, `*KAFKA_BROKER`, `*MOCK*URL`, `*REDIS_HOST`/`PORT`); a database, a bus or a cache
those names do not show but the project does — a driver it depends on, or one a dependency brings that a variable,
a `docker-compose` image or an address confirms — is read from `DATABASE_URL`, `BROKER_URL` or `REDIS_URL` on a
local default. It writes
`semantic-cucumber.json` (`root`), loads `semantics/` **before** the steps — in the command line,
`--require '<root>/semantics/**/!(*.test).ts'` quoted (unquoted, the shell would expand `**` as `*`; your own
steps glob gets quoted too), or, when the
command names no steps, at the head of the `require`/`import` list of the Cucumber configuration file it
reads (`cucumber.js`/`.mjs`/`.cjs`/`.json`/`.yaml`, or `--config`): a command-line path would only come
after the file's own, and a step built on a page needs the browser `init.ts` declares. A configuration
that computes its paths is left alone, `semantics/` goes on the command line, and `init` says what to
move. Each command also gets the report formatter **with a destination**, `reports/.semantic-report.stream`, which stays empty: the report and the trace go to their own files (without one it takes stdout,
where Cucumber keeps a single formatter and would drop your `pretty`). A command whose configuration file already declares the formatter gets it with the same destination, and Cucumber,
which keeps one formatter per destination, writes a single report whichever profile the command reads. A
`cucumber-js` typed by hand reads the configuration file but not the scripts, so it writes no report unless it adds
the formatter, which `init` says at its end. Without the formatter, that run ends with a recommendation of
`semantic-cucumber run` and the list, one a line, of what it did not do: no report, and as the project declares
them, none of the ways of doing of `.via`, the test environment, the variables and the default stack. It adds `test:integration:semantic`
— your own npm script filtered on `@semantic` (`npm run <script> -- --tags @semantic`, with its hooks,
world and environment) when one ends with `cucumber-js`, `semantic-cucumber run --tags @semantic`
otherwise — whose report and trace go to `reports/semantic/`, so a partial run never overwrites the full
suite's; and it attaches the steps. A script other than `semantic-cucumber run` plays no way of doing declared
by `.via`, so `init` then warns you and names `semantic-cucumber run` as the command for CI. `init` reads the script
`package.json` holds, one already there included, and prints nothing when that script is `semantic-cucumber run`.
It ends by saying that the library's hooks change the suite's
timing: a test that turns unstable once hooked up most likely waited too little before, which several runs tell.

A suite whose support files launch a Playwright browser is a **front** suite: `init.ts` is built on
`front()` from `@semantic-cucumber/playwright` (refused, with the install command, when `package.json`
does not declare it), and only the application address and the mock server are asked. The library
opens its own browser beside the suite's, even before any page is declared, and closes it at the end of
the run. Options: `--tests`, `--base-url`, `--database-url`, `--broker-url`, `--mock-url`, `--cache-url`
(`none` drops a proposal). A value it can neither find nor ask is refused by the name of its option. In a terminal, each
connection is a menu: read the variable the suite already reads, its default shown; another address, asked only then (Enter alone goes back to the menu),
which becomes the default of that same variable (`env.X ?? '<address>'`) — or, when the proposal composes several
variables, of one of its own (`DATABASE_URL`, `BROKER_URL`…); or none, for all but the application's address. Before writing, a terminal shows
the files in a small explorer, the list on the left and the selected file on the right (↑↓ a file, PgUp/PgDn to
scroll, Enter to go on); outside one, or with `--dry-run`, they are printed whole.

### `generate`

```text
semantic-cucumber generate use-case --description <text> [--name <name>] [--domain <d>] --route "<METHOD> <path>" --access <authenticated|restricted|public|login>
semantic-cucumber generate use-case --description <text> [--name <name>] [--domain <d>] --event <event>
semantic-cucumber generate use-case --description <text> [--name <name>] [--domain <d>] --page <Page> --access <authenticated|restricted|public|login>
semantic-cucumber generate actor <name> --kind <Human|Anonymous|Service|Consumer|Cron|Webhook|System>
semantic-cucumber generate system <name> [--family ExternalAPI|Mailbox] [--with-behaviour] [--domain <d>] [--mount-path <path>]
semantic-cucumber generate table <table> --db <view> [--domain <d>] [--store sql|mongo]
semantic-cucumber generate page <name> --route <route> (--scope <css> | --whole-screen) (--access <public|authenticated|restricted> | --role <unauthenticated|forbidden|not-found>)
```

| kind | writes |
|---|---|
| `use-case` | `domains/<d>/use-cases.ts`, created or completed (`use-cases.ts` when the features have no domain folder). Named after its description (`Place an order` → `placeOrder`) unless `--name` says otherwise; a name another use case has is refused. Its route among those of the project's inventory, browsed in columns by its segments (→ opens, ← goes back, typing filters), each method marked ○ when no use case declares it, ● with the one that does; no actor is named to play it, since any actor may perform a use case, and the phrase it ends on takes `(the ){actor}`. In a project that declares no actor yet, it says how to declare one. `--event` names an event `semantics/` declares, `--new-event inventory:inventory:StockLow` creates one at the end of `events/inventory.ts`, its payload type empty: no access, no actor. `--page OrderPage` names a content page `semantics/` declares with a route, never a page a refusal lands on. The use case is then played on the screen (`ui`), and its `exec` opens that page first, with one key of its input per `:segment` of the page's route. The gestures after it are yours to write. In a project that declares a page with a route, of content or of refusal, the screen replaces the HTTP call, and `--route` is refused. Ends on the next step, to write by hand: the phrase that plays it, in the steps file that already plays its domain, and, for an event, the `@use-case` tag of the scenario (`performs` names the use case of an HTTP one) |
| `actor` | `actors/<name>.actor.ts`, its class extending `Actors.<kind>`, listed in `actors` under the name your phrases use (`'store manager': StoreManager`). `--kind Anonymous` writes no file, and `init.ts` lists `visitor: Actors.Anonymous`, which cannot be extended. A name `init.ts` already lists is refused, and nothing is written |
| `system` | in `systems/`, or `domains/<d>/views/` with `--domain` — an external API several domains call goes without it; as `create({ name, operations })`, or `.with(…)` with `--with-behaviour`, a mailbox as any other system. `--mount-path catalog` also writes the [mount point](#mount-points) of the system into the `semantic-cucumber.json` of the folder the command runs from, created or completed, the rest of the file kept. A whole address, `http://wiremock:8080/catalog`, gives its path. A value that is no path, that holds the path of another API or that the file already gives the system otherwise is refused, and nothing is written |
| `table` | creates `<view>.db.ts` or adds the table to it, with its row type. `--store` chooses the form of a **new** view: `sql` (default) or `mongo` (a `DocumentDatabase` and a `collection`). Never writes a `reset`: a deletion is written by you, explicitly |
| `page` | `pages/<name>.page.ts`, listed in `pages`. A `--route` without its first `/` is refused. `--scope` gives the CSS selector of the element the page is shown in, `--whole-screen` a page shown on the whole screen. One of them is required, never guessed, and a selector only a test engine understands is refused. `--role` writes a page a refusal lands on, with its `role: PageRole.X` and no access, and is refused with `--access`. In a terminal, one menu asks who may see the page or which refusal it shows |

- Without `semantics/init.ts`, the first generation **creates** it: `--infra back|front` (asked in a
  terminal) and `--base-url` (default `localhost:3000` / `localhost:4200`, read first from `APP_BASE_URL`).
- In a terminal, anything missing is **asked** through a menu (your domains and database views are
  offered). Outside a terminal (CI, script, agent), a missing value is refused, naming the parameter.
- `semantics/` is found through its `init.ts` (or `--root`). An existing file is never overwritten. An
  `init.ts` of unexpected shape is not modified: the lines to add are printed instead. `--dry-run` shows
  without writing.

---

### `config`

Your own settings, apart from any project: what you prefer wherever you work.

```bash
semantic-cucumber config                 # each setting, its value and where it comes from, and the file
semantic-cucumber config locale fr       # the language you read the report and the console in
semantic-cucumber config port 4300       # the port of the served report (default 4242)
semantic-cucumber config port --unset    # back to the default
```

| setting | values | default |
|---|---|---|
| `locale` | `en`, `fr` | the project's `locale`, else `en` |
| `port` | 1024–65535 | `4242` |

**The port is fixed**, so a report's addresses (`http://localhost:4242/projects/<project>/`) survive a new
launch and can be bookmarked. Taken by another server, the next free one serves the report, and the console
says so. Only the report itself may run the tests or change a setting through the server: a request from any
other page is refused.

The file is `config.json` in your configuration folder — `$XDG_CONFIG_HOME/semantic-cucumber/` (default
`~/.config/…`) on Linux, `~/Library/Application Support/semantic-cucumber/` on macOS,
`%APPDATA%\semantic-cucumber\` on Windows — or wherever `SEMANTIC_CUCUMBER_CONFIG_FILE` points. You may edit it
by hand; a value it cannot take is left out and said, and never fails a command.

**From the report**, the gear at the right of the header holds the same settings: the language you read in,
and the port. Served, a choice there is written to your settings (the language at once, the port at the next
launch); in a written report, the gear changes the language for you only and tells where your settings are.
The home pages — the server's, an application's, a project's — hold them at the foot of their rail, under
**Settings**: they are your machine's, not a project's.

### `history`

The home of a project shows the gauges of its Summary: a back's case coverage and covered routes, a front's
actions touched, rights tested and reactions to events — a front's case coverage would count its reactions only —,
and the semantic migration of both. An application adds each family up apart: the cases of its backs, the actions and
rights of its fronts, never one into the other. A use case only a message triggers has no HTTP case, whoever plays
its scenario.

Each complete `run` adds a point to the project's history: its gauges (case coverage, covered routes, semantic
migration), by domain, the cases of each use case, and what the run measured. A curve is a branch on one stack: two
stacks of one suite measure different things, and are never drawn as one line. The project's home draws the last two
weeks of its default stack under each gauge, and its **History** button opens the curves — each stack as
`branch · stack`, a stack whose `tags` play part of the suite saying so —, a branch against `main` on its own stack,
and what changed between two points, told in sentences. The history lives on your machine, beside the registry of projects, in
a store with a folder per project, named after the project: `store/projects/<project>/` holds `history/<branch>.jsonl`,
the model and run of the last run of each branch (`latest/<branch>/`) and `project.json`. It is never in the
project's repository, and nothing is kept under `CI`. A project whose clone is gone stays listed, its last report
read from the store.

The store and the registry are shared by every project of the machine, and each project installs its own version of
the library. They bear a format number — `format.json` at the root of a store, the `format` field of the registry —,
absent as long as the format is the first one. A version that meets a greater number leaves the files alone: the run
plays and writes its report, no point joins the history, and the end of the run says to update `semantic-cucumber`
in the project. A results repository written by a later version refuses `history publish`, **Fetch** and
`history collect` the same way. A project is kept under its name: two different projects of one name share one
history, on a machine and in a results repository alike.

A new project has no past. `history backfill` rebuilds it from git:

```bash
semantic-cucumber history backfill              # the last 90 days of the branch checked out
semantic-cucumber history backfill --since 30
```

It checks out the last commit of each day in a working tree of its own — your branch and your changes untouched —,
runs the analysis there and adds its point, dated by the commit. Those points have no run measure (green
scenarios, duration): nothing ran. The days already measured are left as they are. The home page offers the same
while a history is shorter than a month.

**Sharing the results.** An application's results — or a project's of none — can be put in a git repository of
their own, on GitLab or GitHub, for everyone who works on it. The application's page offers it under its title:
create an empty, private repository, paste its URL; the server checks it reaches it with your git keys (it asks
for no password: use the SSH URL, or a credential helper), then writes `"hub": "<url>"` in the
`semantic-cucumber.json` of each of its services, to commit. **Publish now** sends the application's services from
your store: a clone, the snapshots it lacks added, the more recent last runs, `hub.json` — what the repository
holds —, one commit, a push, replayed from a fresh clone when another machine pushed meanwhile. The same from a
terminal, in any of its projects:

```bash
semantic-cucumber history publish
```

Each publication also writes the repository's **pages** in `public/` — the application's home, its Box view, each
service's last report, as the server shows them, with relative links and nothing that needs a server — and, once,
the job that puts them online: `.gitlab-ci.yml` on GitLab, `.github/workflows/semantic-cucumber-pages.yml` on
GitHub (Settings → Pages, source GitHub Actions). The pages are generated on your machine: the job only publishes
them, no install. Restrict them to the repository's members (GitLab: Settings → General → Visibility → Pages).

**Fetch**, beside it, reads the repository back: a fresh clone, and every snapshot and last run your store lacks
added to it — your own runs stay, nothing comes twice. The services you never cloned then show on the application's
page, to read; the curves count the runs of every machine that published. The server never fetches of itself: the
line says when you last did.

When the repository moved since you last published or fetched, the page says so, and names under the notice the
cases each project gained or lost since the last of its points you hold — the lost ones first, four lines shown, the
others behind *Show more*. Reading them takes one clone per new commit of the repository; merging still waits for your click.

**Under CI** (`CI` set), a run keeps its point in `reports/store/`, beside its report, instead of your machine's
store: the CI's machine is thrown away, the job keeps the folder as an artifact. The point says it comes from the
job (`CI_JOB_NAME` on GitLab, `GITHUB_JOB` on GitHub), on the branch the CI built (`CI_COMMIT_REF_NAME`,
`GITHUB_HEAD_REF` or `GITHUB_REF_NAME` — git itself sees a detached commit), and the repository's address without
the credentials of the CI's clone.

**Publishing from CI.** The last jobs of a project's pipeline publish its results themselves:
`semantic-cucumber-results`, in GitLab's last stage (`.post`, `when: always`), receives every earlier job's
artifacts — keep each suite's `reports/` in them — and runs `history collect --into <group>/<results repository>`,
which publishes them as **Publish now** does, the projects of the repository's application only; then
`semantic-cucumber-pages` triggers the results repository's pipeline, since a push made with a job token starts
none. The push uses the project's job token: the results repository lets the project in through its allowlist
(*Settings → CI/CD → Job token permissions*) and allows its pushes (both boxes of *Additional permissions*); whoever
starts the project's pipeline must be at least Developer there. Otherwise set `SEMANTIC_CUCUMBER_HUB_TOKEN` in the
project's variables: a token of the results repository with `write_repository`. The results repository's own
pipeline only serves the pages: a publication brings the one the library wrote back to that.

**Publishing from GitHub Actions.** No job on GitHub receives another's artifacts, so the publication is a workflow
of its own, `.github/workflows/semantic-cucumber-results.yml`: it starts on `workflow_run` at the end of each run of
your test workflows, red ones too, downloads that run's artifacts — upload each suite's reports folder with
`actions/upload-artifact`, `if: always()` — installs the project and runs `history collect --into <owner>/<results
repository>`. A workflow's own token writes to its repository only: store a token of the results repository
(fine-grained, *Contents: Read and write* on that repository alone) as the `SEMANTIC_CUCUMBER_HUB_TOKEN` secret of the
code repository. Its push starts the results repository's pages workflow. While your `.npmrc` reads the lib from
GitHub's registry, the workflow installs it with the `SEMANTIC_CUCUMBER_PACKAGES_TOKEN` secret, a classic token with
`read:packages`, handed to the variable the `.npmrc` reads. GitHub starts a `workflow_run` from the default branch
only: push the workflow there.

**Wire the CI**, beside the repository's address, leads to a page of its own — `/applications/<name>/ci`, or
`/projects/<id>/ci` for a project of no application —, a step-by-step guide to have your projects' pipelines feed it,
on GitLab or GitHub. Keep it open in a tab while you go back and forth to the forge: it reads your files again each time
you come back to it, and counts the steps done. A diagram heads it: your code repository on one side, the results
repository on the other, each step numbered where it acts. It shows the two jobs before writing them at the end of
`.gitlab-ci.yml`, never over a job of yours — commit and push them yourself —, and brings an earlier guide's jobs up
to date in place. The settings only GitLab knows link to their page, drawn as GitLab shows them, for you to tick once
done. The last step waits for the CI's first publication, and offers to fetch it. On GitHub, the guide shows the
upload step each test job lacks, writes the results workflow whole — the file is the guide's alone, written again
when a test workflow is added or renamed —, then leads to the two secrets above, the packages one only while the
`.npmrc` asks for it. The diagram and **An error?** are GitLab's only.

**An error?**, under the last step, first asks which job failed. The trigger job has no log, its error only in a
tooltip that cannot be copied: the guide lists its messages, to click. Another job's log is pasted: it names what went
wrong — no result in the artifacts, the clone or the push refused, the trigger refused — leads back to the step that
sets it right, unticking it when you had ticked it, and says whether to retry the failed job (a setting changed) or
to push (a file changed). The log is read on your machine and goes nowhere else. A log it does not know says so:
that error is the next one for the guide to learn.

A repository already holding another application is refused, nothing overwritten; one holding only what GitLab or
GitHub create with it (a README, a licence, a `.gitignore`) counts as empty. A project's repository is laid out as
an application's of one service: it becomes its application's later, nothing moved. The **Manage the application**
dialog shows the repository, to change or take out.

### `projects`

The library keeps a short list of the projects you played it in, so you can find a report again without
remembering where the project lives:

```bash
semantic-cucumber projects                 # numbered, the most recently used first, with the last run
semantic-cucumber projects open 2          # opens the report the last run of project 2 wrote
semantic-cucumber projects open orders-service
```

`semantic-cucumber` alone, outside any project, shows the same list. `open` opens the file
`reports/semantic-report.html` as the last `run` left it, without a server; in the project,
`semantic-cucumber` serves the report as usual.

**What is written, and where.** Every `semantic-cucumber` command played in a project (a folder with
`features/` or `semantics/`) records it: its path, its name, when it was last used, and after a `run`, when it
ran and where it wrote its report and its model; and how the command launched it (the suite's folders, the
options `run` replays, the `node` it ran under), so the report server, restarted or stopped for idleness, serves
the project again — home page and run button — without waiting for its next command. Nothing of the tests, no
environment variable. Running
Cucumber yourself records a run only when it uses the execution formatter (§18), which writes the report;
without it, `cucumber-js` and your IDE record nothing. Neither does a `--dry-run`, `--help`, a report
joining several services, nor any command under `CI`. A `cucumber-js --dry-run` with the formatter executes
no step: the formatter then writes neither report nor model and adds no point to the history, those of the last run
stay, and a line says so. A project whose folder is gone leaves
the list at the next reading; the path identifies a project, so two clones of one repository are two projects.
An application counts a service once all the same: when two folders hold a service of one name, its page and its
map read the folder whose run is the most recent, and the page names the folder read and those left aside.

| system | registry |
|---|---|
| Linux | `$XDG_STATE_HOME/semantic-cucumber/projects.json` (default `~/.local/state/…`) |
| macOS | `~/Library/Application Support/semantic-cucumber/projects.json` |
| Windows | `%LOCALAPPDATA%\semantic-cucumber\projects.json` |

**Switch projects from the report.** Once the registry holds several projects, the title of the report is a
switch: it lists them, the most recently used first, and opens the last report of the one you pick (a project
without a run is greyed). Served, the project is part of the address — `http://localhost:4242/projects/<project>/`,
the view after it in the fragment — so a reload or a shared link keeps both; the id is the project's name, followed
by a short hash of its path only when two projects bear the same name. A written report leads to the others by
their files, and keeps the list as it was when written: it carries the paths of your other projects, mind it
before you share the file.

**Turn it off** with `SEMANTIC_CUCUMBER_NO_REGISTRY=1`: no command writes to it then; `projects`
still lists what is there. A registry that cannot be read or written never fails a command.

## 16. `semantic-cucumber.json`

At the root of the suite (the directory you run the CLI from):

| field | meaning |
|---|---|
| `root` | the integration tests root |
| `reports` | the reports folder (default `reports`) |
| `locale` | `"en"` (default) or `"fr"` ([§14](#14-language)) |
| `application` | the application the project belongs to, e.g. `"shop"`: the server lists the projects that give the same name together, under it, and gives the application a home of its own (`/applications/<name>/`): its gauges added up, its services the most worrying first, and the map of the events they exchange, read from their last runs |
| `hub` | the git repository the results of the project's application — or of the project alone — are shared in, e.g. `"git@gitlab.com:team/shop-semantic.git"`; written by the server when you associate one from the application's page, read by `history publish` |
| `ways` | `"coverage"` (default) or `"exhaustive"` ([§13](#13-ways-of-doing-via)) |
| `httpRoutes` | the application's route inventory, as `--http-routes` takes it: a tsoa `routes.ts` or an OpenAPI document (relative to this file), or the URL the application serves it at ([`--http-routes`](#options)) |
| `domainTags` | the API tags of each domain of `features/` whose name is not the tag's: `{ "promotions": ["summer-sale"] }` |
| `secrets` | the names whose value the run masks or shows beyond its own rule: `{ "mask": ["exchangeCode"], "show": ["searchToken"] }`. `mask` adds names to mask. `show` leaves a name shown, unless its value is a JWT or a `Bearer` value: any other value under that name is published as it is. A name is compared whole, whatever its case and its dashes, so `email` does not cover `userEmail`. A name in both lists, a key other than `mask` and `show`, or a list that is not a list of names is refused by `check` and by the run |
| `watchUndeclared` | the tables no view declares: `ignore` lists those to leave out (`*` matches any run of characters), `"tables": false` turns their watch off |
| `sequenceTrace` | the sequence NDJSON written by the instrumented service ([§19](#19-sequence-diagrams-semantic-cucumberotel)); purged before each run, handed to the report, and passed to the environment as `SEMANTIC_CUCUMBER_TRACE_FILE`, which switches the instrumentation on |
| `env.up` | command run before the tests |
| `env.start` | long-running command started in the background (a dev server) |
| `env.health` | URL polled until it answers 2xx |
| `env.healthTimeoutSeconds` | how long to wait for `health` (default 180) |
| `env.down` | command run after the tests |
| `env.vars` | **defaults** for the environment of the commands and of `init.ts`: a variable already exported (by your shell, your CI) wins, and `run` names the ones it kept; a stack chosen with `--stack` wins over both |
| `mocks.seenByApp` | the address of the `withApi` mock server as the application reaches it (`http://partners:8080` from a container); used only by `overrides` |
| `mocks.mountPoints.<backend>.at` | **required** in each mount point: a path under the `withApi` mock server (`/catalog`), or the URL of another mock server ([mount points](#mount-points)) |
| `mocks.mountPoints.<backend>.seenByApp` | that address as the application reaches it; used only by `overrides` |
| `mocks.mountPoints.<backend>.overrides` | the application's variable `run` sets to this backend's address, before `env.up` |
| `stacks` | named sets of variables, one per engine axis ([§17](#17-stacks-one-suite-several-engines)) |
| `defaultStack` | a stack name, or a list of names |
| `matrix` | what `run --stack all` plays, one run each: a list of stack names or of combined lists (`["mysql", ["postgres", "rabbit"]]`); each declared stack alone by default |

```json
{
  "env": {
    "up": "docker compose up -d --build --wait orders",
    "down": "docker compose down --volumes"
  },
  "stacks": {
    "mysql":    { "vars": { "COMPOSE_PROFILES": ["mysql"],    "DATABASE_URL": "mysql://root:root@localhost:3307/shop" } },
    "postgres": { "vars": { "COMPOSE_PROFILES": ["postgres"], "DATABASE_URL": "postgres://shop:shop@localhost:5433/shop" } }
  },
  "defaultStack": "mysql"
}
```

### Mount points

Two external APIs of different backends that declare the same route (same method, paths that can match one call,
not both told apart by `match.body`) at the same address are refused, by `check` and by the run before its
first scenario: a call on that route could not be told apart, so its mock, its coverage and "mock never called"
could go to the wrong one. Two views of one backend pass.

In production, each external API has a domain name of its own, so two APIs may have routes of the same name. During
the tests, one WireMock stands in for all of them at a single address, where those routes would meet. A path added to
that address recreates one address per API. A back's test configuration gives the application
`http://wiremock:8080/catalog` for `catalog` and `http://wiremock:8080/payments` for `payments`. A front that calls
its APIs through its own address does the same with `/api/catalog/…`, which its development server routes to
`catalog`. The systems declare their routes as the API exposes them, without that path. It is the API's mount point.

A mount point gives a backend an address of its own. The key is the `backend` of `Systems.ExternalAPI.create`
(its `name` without one). It may name an external API declared with no operation yet. `semantic-cucumber init` asks for it
after its grid, and `generate system --mount-path` writes it:

```json
{
  "mocks": {
    "seenByApp": "http://partners:8080",
    "mountPoints": {
      "catalog": { "at": "/catalog", "overrides": "CATALOG_URL" },
      "payments": { "at": "/payments", "overrides": "PAYMENTS_URL" }
    }
  }
}
```

The library places the backend's mocks under the mount point and reads only the calls that arrive there, the
path removed: the operations of `semantics/` keep their declared routes. A backend without a mount point stays
at the root of the `withApi` server. `run` sets each `overrides` variable to the mock server as the application
reaches it (the point's `seenByApp`, else the origin of an `at` URL, else `mocks.seenByApp` for an `at` path;
with none of them, `run` refuses to start) followed by the path, here `CATALOG_URL=http://partners:8080/catalog`. It sets them
in its own process, with or without `env`; an exported variable wins, and `overrides` wins over an `env.vars` of
the same name. Under `cucumber-js` alone, nothing computes them. A call that reached the mock server without the
mount point of its backend is listed at the end of the run, in the console.

The documentation site covers it in full: *External APIs*, section *Separating two external APIs that share a
route* (https://semantic-cucumber.dev/docs/systems/external-apis#mount-points).

---

## 17. Stacks: one suite, several engines

A **stack** is a set of environment variables, one per engine axis. Because `init.ts` reads only
`process.env` and the [URL picks the engine](#the-url-picks-the-engine), the same suite runs on MySQL or
PostgreSQL, Kafka or RabbitMQ, by changing variables only.

```bash
semantic-cucumber run --stack postgres,rabbit
```

- Stack variables apply after `env.vars` (they override them) and reach `env.up` as well as `init.ts`.
- **Stacks combine.** A **list** value adds up from one stack to the next (`COMPOSE_PROFILES` →
  `postgres,rabbitmq`); a plain value set by two stacks throws.
- Errors: an unknown stack (the error lists the declared ones); `--stack` without any `stacks` declared;
  `stacks` declared without `--stack` nor `defaultStack` (the error asks you to choose). Without `stacks`,
  nothing changes.
- The run sets `SEMANTIC_CUCUMBER_STACK` (for example `postgres + rabbit`). Each scenario run carries it,
  and the report's home page shows it.
- A stack is a system the run builds and throws away, never a shared environment.
- **`--stack all`** plays every entry of `matrix` ([§16](#16-semantic-cucumberjson)), one run each, and gathers
  them in one report, a scenario × stack matrix; without `matrix`, each declared stack alone. Each run's output goes
  to `reports/stacks/<stack>/run.log`; the console shows one row per stack (its scenarios, what failed, what
  passed, and for a stack that plays only its tagged scenarios, of how many and which tag:
  `postgres + rabbit   3 of 5 scenarios   3 passed   tagged @migrated`), the log of a stack that did not pass, then the summary once and the verdict
  (`✔ 2 stacks, 34 scenarios passed`, then the link). The coverage and the gaps of that summary, like those of
  `check`, read only the reference stack, the first one played, as the report details it. The other stacks show in
  the matrix.

### A stack can filter the scenarios it plays

To migrate a suite progressively to a new engine, a stack may declare a Cucumber tag expression:

```json
"rabbit": {
  "vars": { "COMPOSE_PROFILES": ["rabbitmq"], "BROKER_URL": "amqp://shop:shop@localhost:5673" },
  "tags": "@migrated"
}
```

On that stack, only the scenarios the expression selects are played; the tag name is yours. `run --tags
<expr>` narrows further by hand. Everything combines with `and`: the stacks' tags, `--tags`, and the
suite's own filter from its Cucumber configuration, which is kept. The tag **filters**, it does not route:
the stack is raised once for the run, and the previous stack plays the whole suite in another run.

The run announces `Filter @migrated: 3 scenarios of 5` (5 being what the suite plays without the stacks),
and the report's home page shows the stack, the filter and the count.

### Where the move to a stack stands: `--all-scenarios`

This is the move of a service to another engine, not the migration of a suite to semantic phrases, which the
library reads by itself. `semantic-cucumber run --stack rabbit --all-scenarios` plays the stack **without** its
filter: its tag expression no longer selects, it **marks**. The run then sorts the scenarios three ways:

| | outcome | exit code |
|---|---|---|
| tagged, failing | a **regression** | 1 |
| not tagged, passing | **ready for the stack**: tag it | 0 |
| not tagged, failing | **still to move**, expected | 0 |

A `BeforeAll` or an `AfterAll` that fails makes the run exit with 1 as well, whatever the scenarios did.

The console ends on a section named after the stack, and the verdict counts the scenarios ready for it:

```
Moving to postgres + rabbit
  3 of 5 scenarios tagged @migrated.
  2 more already pass here: tag them @migrated.
    reservation-access.feature:7    A service without credentials is not recognised
    reservation-access.feature:16   A service not allowed to reserve is refused
✔ 5 scenarios passed · 2 more ready for postgres + rabbit
```

The report's home page has a *Migration* section. A `--tags` given by hand still narrows the run. `--all-scenarios` is refused when
none of the chosen stacks declares `tags`.

---

## 18. Running Cucumber yourself: the formatter

`run` plugs a formatter you can also use with a `cucumber-js` command of your own. Its entry point is
`@semantic-cucumber/cucumber/execution-report`:

```bash
npx cucumber-js --format @semantic-cucumber/cucumber/execution-report:reports/.semantic-report.stream \
  --format-options '{"out":"reports/semantic-report.html","run":"reports/semantic-exec.json"}'
```

Give it a destination, as here, in a command as in the `format` of a profile. Without one, it takes the console,
where Cucumber keeps a single formatter, and your `pretty` or `summary` disappears. The file stays empty, since
the report and the trace go to their own files. Declare it once only. Cucumber adds the formats of the configuration
file to those of the command, and a second formatter writes the report twice. A run whose command does not load it
ends on a line saying that no report is written, except a parallel run, whose workers play the scenarios without it.

In an npm script, which npm runs with `cmd` on Windows, an apostrophe quotes nothing: write the options in double
quotes, the JSON's own escaped — `--format-options "{\"out\":\"reports/semantic-report.html\"}"`, which `sh` reads the
same way. It is what `init` writes in `package.json`.

| format option | meaning |
|---|---|
| `out` | writes the report page to this file |
| `serve` | also serves it (without `out`: served only) |
| `run` | writes the run trace, to be read later by `report --out … --from-run` or `model --from-run`, and the frozen model `<project>.model.json` beside it — the same files as `semantic-cucumber run` |
| `model` | `false`: do not write the frozen model |
| `root` | the integration tests root |
| `trace` | the sequence NDJSON of the instrumented service ([§19](#19-sequence-diagrams-semantic-cucumberotel)) |
| `open` | opens the page in the browser |

---

## 19. Sequence diagrams: `@semantic-cucumber/otel`

Optional. Instrumenting the **service under test** with OpenTelemetry lets the report draw what the
service did during each scenario (HTTP, database, messages), as a sequence diagram. The scenario's
`traceparent`, sent with every request and every published event, ties the service's spans to the
scenario.

```bash
npm install --save-dev @semantic-cucumber/otel
SEMANTIC_CUCUMBER_TRACE_FILE=reports/sequence.ndjson node --import @semantic-cucumber/otel/register main.js
```

Under pnpm (12 at least), refuse the install script of `protobufjs`, brought in by OpenTelemetry's SDK: it only
prints a version warning, and pnpm stops the install on it otherwise (`allowBuilds: { protobufjs: false }` in
`pnpm-workspace.yaml`).

`SEMANTIC_CUCUMBER_TRACE_FILE` both enables the instrumentation and names the NDJSON file it writes; without
it, the service starts uninstrumented and says so. Declare the file once, as `sequenceTrace` in
[`semantic-cucumber.json`](#16-semantic-cucumberjson) (or the formatter's `trace` option): `run` purges it
before each run so the diagram shows this run only, and passes it to `env.up` as `SEMANTIC_CUCUMBER_TRACE_FILE`,
as declared — relative to the project, so it holds for a service started from the project folder and in a
container that mounts it there. Every run is then instrumented. The service still loads the instrumentation
itself (`--import`): only the project knows how it starts. With Docker Compose, the service forwards the
variable:

```yaml
    working_dir: /app            # the project folder, mounted
    command: node --import @semantic-cucumber/otel/register dist/server.js
    environment:
      SEMANTIC_CUCUMBER_TRACE_FILE: ${SEMANTIC_CUCUMBER_TRACE_FILE:-}
```

When a scenario has no diagram, the report's Sequence view shows the whole way to one, four steps, each with
its command to copy: declare the trace file (served, an "Add it" button writes the line to your
`semantic-cucumber.json`, created if absent; the file is versioned, so the change goes with your next commit);
install the package (`yalc add` while the project takes the library from yalc, `npm install` otherwise); start the
service with `--import` (the command built from your `start` script when it is `node <file>`); pass the variable
through to the service. When `env.up` raises the environment with Docker Compose, the view says where the last two
go: the `command:` and the `environment:` of the service under test, in `docker-compose.yml`. The library ticks what it can check — the declaration, the package found from the project
folder — and the last two once a run has written a trace. A scenario absent from an existing trace means the
service traced nothing for it: nothing to fix. A service that starts its own OpenTelemetry SDK keeps the
instrumentation out, OpenTelemetry taking one SDK per process: the view says so in place of the steps, and the
package's README says what to do meanwhile.

An exported `SEMANTIC_CUCUMBER_TRACE_FILE`, or one in `env.vars`, wins over `sequenceTrace`. The package
also exports its building blocks (`startSequenceTelemetry`, `FileExporter`…) for composing your own
OpenTelemetry SDK.

---

## 20. Lower-level building blocks

A suite goes through `back()` / `front()` and never registers drivers itself. The following are exported
from `@semantic-cucumber/system` for cases those builders do not cover, and for engine authors.

- **`Drivers.`** — driver factories: `Drivers.sql(url)`, `Drivers.document(url)`, `Drivers.cache(url)`,
  `Drivers.bus({ url, topicPrefix?, … })` (the engine always picked by the URL scheme),
  `Drivers.mongo(db)` (borrows an already open MongoDB `Db` or mongoose `Connection`, never closed by the
  library), `Drivers.wiremock(baseUrl, { baseline? })`, `Drivers.push(client)`.
- **Driver classes and client factories**: `SqlDriver`, `DocumentDriver`, `RedisDriver`, `WiremockDriver`,
  `MessageBusDriver`; `fetchClient`, `mysql2Client(url)`, `pgClient(url)`, `mongodbClient`,
  `redisClient(url)`, `confluentKafkaClient(config)`, `amqplibClient({ url, exchange? })`. A Redis client
  of your own plugs in through the `RedisClient` port (`new RedisDriver(client)`).
- **Dialects**: `mysqlDialect`, `postgresDialect`.
- **`Engines.`** — the engine registry: `Engines.sql | document | cache | bus({ name, schemes, client,
  dialect? })` declares an engine, `Engines.register(...)` makes it known to the infrastructure (before
  `back()`), `Engines.of(url)` finds it, `Engines.list()` lists them. The six built-in engines are
  registered the same way.
- **Contracts**: `sqlEngineContract`, `documentEngineContract`, `cacheEngineContract`,
  `busEngineContract` return test cases `{ name, run }`, independent of any test framework, that an engine
  author plays in their own suite.

Writing an engine is covered step by step in [engines.md](engines.md).
