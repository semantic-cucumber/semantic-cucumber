# Project structure

A semantic-cucumber suite separates two things: the **declarations** (actors, use cases, events,
systems, views, the infrastructure), which form the suite's model, and the **step definitions**,
which use that model. Declarations go in `semantics/`, step definitions go in `steps/`.

This page describes that layout, the rule that keeps it clean, and exactly what
`semantic-cucumber init` and `semantic-cucumber generate` write. For the meaning of each concept,
see [Concepts](concepts.md). For the API itself, see [Reference](reference.md).

## The tree

A back-end service, with its integration tests under `test/integration/`:

```
semantic-cucumber.json            run configuration, read from the directory `run` starts in
test/integration/
  features/                       the Gherkin, unchanged
  steps/                          step DEFINITIONS (Given / When / Then)
    ordering.steps.ts             the steps of a domain
    actor.steps.ts                generic actor steps (Given.Actor, Given.ActorSignedOut, …)
  semantics/                      DECLARATIONS: the model of the suite
    init.ts                       initSemantics({ infra, actors, pages, … }); the views register themselves
    semantic-types.generated.ts   kept in step with init.ts by run, check and generate: types the placeholders; never edited
    actors/
      customer.actor.ts           one class per actor: Actors.<Kind>, credentials, no logic
    events/
      inventory.ts                the events a producer publishes: Events.message({ … }), one file per producer
    domains/
      ordering/                   a domain is a folder
        use-cases.ts              what the application does, the When side: UseCases.create({ … })
        views/                    the systems as this domain sees them: the Then side
          orders.db.ts            a database view
          mailbox.ts              a system of operations projected on this domain
    systems/                      systems shared by every domain, with no domain projection
      payment-api.ts
```

### `semantics/` holds the declarations

Everything that describes the suite's world is declared once, in `semantics/`: the actor classes,
the use cases and events, the systems and their views, and `init.ts`, which wires them together
with the infrastructure (`back(…)` or `front(…)`).

### `steps/` holds the step definitions

Step definitions (`Given.Actor`, `When.ActorPerforms`, `When.EventReceived`, `Then.Fact`, …)
live in `steps/`, usually one file per domain. They import what they need from `semantics/`. When
you move an existing suite to semantic-cucumber, you rewrite its steps where they are, without
creating a parallel file.

### A domain is a folder

A use case belongs to the `ordering` domain because its file is in `domains/ordering/`. Nothing in
the code names the domain. Inside a domain:

- `use-cases.ts` holds what the service does, triggered by a request or a message. This is the `When` side.
- `views/` holds what is observed of its effects: the systems as this domain sees them. This is the
  `Then` side.

An event has no domain: it has as many as the use cases that react to it. It belongs to the service that publishes
it, so it is declared once in `semantics/events/<producer>.ts`, and the use cases import it.

The library finds declarations by their content, not by these folder names. `views/` and `events/` are a
convention; `domains/<domain>/` is the exception: the folder is what gives a use case its domain.

### View or system?

A **view** projects a system onto one domain (`domains/<domain>/views/`). A system shared by every
domain, with no domain-specific projection, goes in `systems/`. One database can have several
views, one per domain that reads it.

### Several services in one repository

Each service carries its own suite, with the tree above under `<service>/test/integration/` and
its own `semantic-cucumber.json`. A peer service called over HTTP is a `Systems.ExternalAPI` in the
caller's suite (mocked with `Given.Fact`, its calls checked with `Then.Fact(…).requested` or
`.not.requested`), and the system under test in its own suite.

## The import rule

This rule keeps the scenarios' vocabulary free of technology:

- **A step definition file never imports `@semantic-cucumber/system`, nor a project helper that touches a
  system** (a database wrapper, a mock-server client). It imports `@semantic-cucumber/cucumber`,
  `semantics/`, and whatever carries no technology: your test data, your constants. The combinators it
  needs (`within`, `throughout`, `params`, `body`, `times`) and the types it reads (`CompositeDelta`,
  `RecordedRequest`) are re-exported by `@semantic-cucumber/cucumber`. During a migration, the old bodies
  kept in `.forLegacyScenarios` keep their own imports until they go
  ([shared phrases](reference.md#shared-phrases-forlegacyscenarios)).
- **Technology lives in the views, the systems and `init.ts`.** These are the only files that import
  `@semantic-cucumber/system` (or `@semantic-cucumber/playwright` for a browser suite).
- **Nothing in `semantics/` calls a system through a project helper** (a hand-written database
  wrapper, a mock-server client). That access goes through the library's views and systems, so
  the library can observe it. A project's own HTTP transport or authentication helpers are fine:
  they do not touch a system.

You can check the first rule with a `grep`:

```bash
grep -rl "@semantic-cucumber/system" test/integration/steps   # must print nothing
```

## A browser suite

A front-end suite has the same skeleton (`semantics/` for declarations, `steps/` for definitions,
the same import rule), with a few differences:

```
semantics/
  init.ts                 initSemantics({ infra, actors, pages, … }), infra = front({ baseUrl })…
  semantic-types.generated.ts
  actors/
  pages/                  one file per page: UI.page({ route, scope, … })
    layout.page.ts        a page shared by every screen stays flat
    catalog.page.ts
    access/               a sub-folder only when one theme has several pages
      forbidden.page.ts
      not-found.page.ts
  systems/
    orders.ts             an HTTP API the front calls: Systems.ExternalAPI
  events/
    notifications.ts      events pushed to the page, if any: one file per producer
```

- **A page is not a view.** A page is a route-scoped lens on the browser, the way a table is a part
  of a database. It belongs to the structure of the browser system, not to a domain. A front
  suite may have no views at all and assert on its pages directly.
- **An API the front calls is a `Systems.ExternalAPI`**, as in a back-end suite. Only the
  infrastructure changes: `front(…).withApi('interception')` intercepts the browser's requests,
  `withApi({ baseUrl })` points at a mock server.
- **Actor gestures** (navigate, click, fill) are provided by the library. A front suite has
  nothing to declare in `use-cases.ts` for them.
- **Create `domains/<domain>/` only when a domain earns it**: several pages, events and a system
  of its own. Until then, a flat `.page.ts` file is enough; events go in `semantics/events/<producer>.ts`.

Pages and UI steps are described in [Front](front.md).

## `semantic-cucumber.json`

`semantic-cucumber run` reads `semantic-cucumber.json` from the directory it starts in. The file is
optional: `init` writes it (`root`) only when it hooks into an existing suite, `generate` never. Its main keys:

```json
{
  "root": "test/integration",
  "env": {
    "up": "docker compose up -d",
    "health": "http://localhost:3000/health",
    "down": "docker compose down"
  },
  "locale": "en"
}
```

- `root`: the folder holding `features/`. Without it, `run` uses the current directory if it has a
  `features/` folder, then `test/integration`.
- `env`: how to bring the environment up and down around the run (`up`, `start`, `down`,
  `health`, `healthTimeoutSeconds`, `vars`). Without `env`, `run` assumes the environment is
  already up.
- `stacks` / `defaultStack`: named sets of variables, to play the same suite on several engines.
- `locale`: the language of what the library writes, `en` (default) or `fr`.

All keys are listed in [Reference](reference.md).

Unless the suite's root holds its own Cucumber configuration file (`cucumber.mjs`, `cucumber.js`,
…), `run` loads `features/**/*.feature`, then `semantics/**/!(*.test).ts` and `steps/**/*.ts`, all from the
suite's root. TypeScript steps are loaded with `ts-node` when the project has it and they are not ES modules (no
`"type": "module"` in the nearest `package.json`), otherwise as ES modules through `tsx`, which `run` registers itself if the project has it installed, or through Node's own
type stripping.

## What `init` writes

`semantic-cucumber init` does one of two things:

- **A new suite**: it asks questions, so it runs only in a terminal. Outside one (a script, CI), it
  refuses and points to `generate`, which takes everything as options. It refuses to run if the suite
  already has a `semantics/init.ts`.
- **A Cucumber suite that already runs**: it hooks into it, without questions, its answers given as options
  (`--tests`, `--base-url`, `--database-url`…), so it runs outside a terminal too. See
  [You already have a Cucumber suite](../README.md#you-already-have-a-cucumber-suite).

```bash
npx semantic-cucumber init            # from the project root; --root <dir> to start elsewhere
```

When step files already import `@cucumber/cucumber`, `init` asks none of these: it hooks into that suite
([reference](reference.md#init)). Otherwise, the questions, in order:

1. **Where the suite lives.** Detected from the project's `.feature` files and confirmed. When
   none is found, it suggests `test/integration`.
2. **Back or front.** Front is proposed when the project installs Playwright (`@playwright/test` or `playwright`).
3. **Where the service answers.** Its address, `http://localhost:3000` (back) or `http://localhost:4200` (front)
   by default: the default of `APP_BASE_URL` in `init.ts`.
4. **The actors.** A name, then a nature (`Human`, `Service`, `Consumer`, `Cron`, `Webhook`,
   `System`), until you enter an empty name.
5. **The kinds of systems.** For a back-end suite, among MySQL, PostgreSQL, MongoDB, Kafka, RabbitMQ, Redis and
   external HTTP APIs (simulated by a mock server). The list opens with what the project shows already ticked,
   each with why: a driver the project depends on (`mysql2`, `pg`, `mongodb`, `kafkajs`, `amqplib`, `redis`…), or
   one a dependency brings that a second proof confirms — an environment variable the code reads, an image of a
   `docker-compose` file, an address in the configuration. A driver a dependency brings that nothing else
   confirms is shown, with the way it comes, unticked. For a front-end suite, how the API the page calls is
   simulated: browser interception, a mock server, or no API.
6. **The domains.** A comma-separated list, possibly empty.
7. **A grid of names per domain.** For each domain (or once, for shared systems, when no domain is
   given), the names of the database views, external APIs or pages it holds. An empty cell
   declares nothing.
8. **The path of each external API.** Once per API the grid names, after the address of the mocks
   (`<WireMock address>`, or `<application address>` when the browser intercepts the calls). Copy what the test
   configuration adds to that address for the API, or press Enter for none.
9. **On a front end, the page of each refusal.** For 401, 403 then 404, the address the application leads a refused
   user to, or Enter for none.

It then prints a recap of every file it will write and asks for confirmation. Nothing is written
before that. It ends on the connections `init.ts` reads from the environment, each with its default, and
the next steps.

The files, under `<suite>/semantics/`:

| Answer | File | Listed in `init.ts` |
|---|---|---|
| (always) | `init.ts` | — |
| (always) | `semantic-types.generated.ts`, the types of the placeholders | — |
| an actor | `actors/<name>.actor.ts` | `actors: { … }` |
| a MySQL name in a domain | `domains/<domain>/views/<name>.db.ts`, an empty `Systems.SqlDatabase` view | no: a view registers itself |
| a MongoDB name in a domain | `domains/<domain>/views/<name>.db.ts`, an empty `Systems.DocumentDatabase` view | no: a view registers itself |
| an external HTTP API in a domain | `domains/<domain>/views/<name>.ts`, a `Systems.ExternalAPI` | no: a system registers itself |
| a page | `pages/<name>.page.ts`, route `/<name>` | `pages: [ … ]` |
| a page of refusal | `pages/<name>.page.ts`, its `role: PageRole.X` | `pages: [ … ]` |

A path given to an external API goes, beside the suite, into the `semantic-cucumber.json` of the project, as
`mocks.mountPoints.<name>`. Only the members it adds change, the rest of the file kept as written.

A name given outside any domain goes to `systems/` instead of `domains/<domain>/views/`. Pages
always go to `pages/`, flat.

The generated `init.ts` reads every connection from the environment, with a local default. For a
back-end suite with MySQL, Kafka and external HTTP APIs, and two actors:

```ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { OrderManager } from './actors/order-manager.actor';

const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root@localhost:3306/shop' })
  .withBus({ url: process.env['BROKER_URL'] ?? 'kafka://localhost:9092' })
  .withApi({ baseUrl: process.env['MOCK_BASE_URL'] ?? 'http://localhost:8080' });

initSemantics({
  infra,
  actors: { customer: Customer, 'order manager': OrderManager },
});
```

The database is named after the project folder (`shop` above): adjust it, and every default, in
`init.ts`. No password is ever written; put it in the environment variable. With both MySQL and
MongoDB, the document database is declared as a second, named instance,
`.withDatabase('documents', { url: process.env['MONGO_URL'] ?? 'mongodb://localhost:27017/<project>' })`,
and the MongoDB views carry `database: 'documents'`. With both MySQL and PostgreSQL, PostgreSQL is the instance
`'postgres'`, read from `POSTGRES_URL`. RabbitMQ beside Kafka is the bus `'rabbitmq'`, read from `AMQP_URL`; alone,
from `BROKER_URL`. Redis is read from `REDIS_URL`.

A front-end `init.ts` uses `front` from `@semantic-cucumber/playwright`, on
`http://localhost:4200` by default:

```ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/playwright';

const infra = front({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:4200' })
  .withApi('interception');

initSemantics({
  infra,
});
```

The database views `init` creates have no table yet. Add tables with `generate table`.

## What `generate` writes

`semantic-cucumber generate` adds **one** declaration at its place in the tree and, for an actor or a
page, lists it in `init.ts`:

```bash
npx semantic-cucumber generate use-case --description <text> --route "<METHOD> <path>" --access <authenticated|restricted|public|login>
npx semantic-cucumber generate use-case --description <text> --event <event>
npx semantic-cucumber generate use-case --description <text> --page <Page> --access <authenticated|restricted|public|login>
npx semantic-cucumber generate actor <name> --kind <Human|Anonymous|Service|Consumer|Cron|Webhook|System>
npx semantic-cucumber generate system <name> [--family ExternalAPI|Mailbox] [--with-behaviour] [--domain <d>] [--mount-path <path>]
npx semantic-cucumber generate table <table> --db <view> [--domain <d>] [--store sql|mongo]
npx semantic-cucumber generate page <name> --route <route> (--access <public|authenticated|restricted> | --role <unauthenticated|forbidden|not-found>)
```

| Command | File, under `semantics/` | Listed in `init.ts` |
|---|---|---|
| `generate use-case` | `domains/<d>/use-cases.ts` (`use-cases.ts` when the features have no domain), created or completed | no: any actor may try a use case |
| `generate actor <name> --kind <nature>` | `actors/<name>.actor.ts`, none for `Anonymous` | under `actors: { … }`, `<name>: Actors.Anonymous` for an anonymous one |
| `generate table <table> --db <view>` | `domains/<d>/views/<view>.db.ts` with `--domain`, else `systems/<view>.db.ts`. An existing view gets the table added. | no: a view registers itself |
| `generate system <name>` | `domains/<d>/views/<name>.ts` with `--domain`, else `systems/<name>.ts` | no: a system registers itself |
| `generate page <name> --route <r>` | `pages/<name>.page.ts`, with `role: PageRole.X` for a page a refusal lands on (`--role`) | `pages: [ … ]` |

File names are written in kebab-case. The folder of a domain is not: `--domain` is written as given, because
`check` compares it to the folder of `features/`. After writing `init.ts`, `generate` refreshes
`semantic-types.generated.ts`, so a new actor is typed in the callbacks at once.

### `generate use-case`

`generate use-case` declares the use case alone. Any actor may perform it, whether an HTTP call triggers it or it is
played on the screen, so it asks for no actor and its `exec` names none. An actor is declared apart, with
`generate actor`. In a project whose `init.ts` lists no actor yet, the command ends by saying so. In a terminal it
asks, in this order:

1. **its description**, in the team's language: the report shows it as written;
2. **its name**, taken from the description and written in the field, to accept with Enter or to type over:
   `Place an order` gives `placeOrder`, `Passer une commande` gives `passerCommande` (accents and articles left out).
   It is the name of the `@use-case:<name>` tag and of the imports; a name another use case has is refused, with its
   file;
3. **its domain**, a folder of `features/`, or a new one; not asked when the features have no folders;
4. **what triggers it**, an HTTP call or an event received. When `semantics/` declares a page with a route, the
   screen replaces the HTTP call: a front serves no route, and its HTTP calls are what its gestures cause;
5. **its route**, among those of the project's inventory (its OpenAPI document or its tsoa `routes.ts`, as `run`
   reads them), browsed in columns as a file browser shows folders: the first column holds the first segment that
   tells the routes apart (`/v1` left out), → opens the next one, ← goes back, and a path ends on its methods, ○ when
   no use case declares one yet, ● with the use case that does. Each segment counts the routes left to declare under
   it; typing keeps only the branches leading to a route containing what is typed. Without an inventory, or with
   « a route to type… », it is typed;
6. **its access**, `authenticated`, `restricted`, `public` or `login`.

A use case played on the screen asks, in place of the route, **the page it opens first**, among the pages declared
with a route. Its `exec` opens it, each `:segment` of the route a key of its input, and the gestures after it are yours to
write, and the next step says where:

```ts
export const cancelOrder = UseCases.create({
  description: 'Cancel an order',
  ui: {
    access: 'authenticated',
    exec: async (actor, { orderId }: { orderId: string }) => {
      await actor.open(OrderPage, { orderId });
    },
  },
});
```

A use case an event triggers names it, `message: <event>`, and no actor plays it, so question 6 is not asked.
The event is chosen among those `semantics/events/` declares, grouped by the service that publishes them, or created:
its service (a file of `semantics/events/`, or a new one), its topic among those the service already publishes on, its
name on the wire (`StockLow`), and its constant, proposed from it (`stockLow`). An event already declared at that
topic and name is refused. It is written at the end of its service's file, with an empty payload type to complete:

```ts
export interface StockLow {}

export const stockLow = Events.message<StockLow>({ topic: 'inventory', event: 'StockLow' });
```

When the channels declare several message factories (`messageFactories`), it asks which one builds the event's
message (`factory`): a factory turns what the scenario writes into the message sent, its encoding or its envelope,
and each is shown with its code and where it is declared. Each menu ends on a line, so the
end of a list shows before the arrows go back to its top.
It ends on the next step, to write by hand: the `When.ActorPerforms` (or `When.EventReceived`) phrase that plays it in
a scenario, in the steps file that already plays the most use cases of its domain. That phrase takes `(the ){actor}`: any
actor may try a use case, one the application refuses included, so the same step plays its nominal case and its
refusals. For a use case an event triggers,
it adds the `@use-case:<name>` tag of that scenario: `performs` names the use case an actor plays, but an event
triggers every handler of the service, and the tag names the one tested.

Outside a terminal, each answer is an option: `--description`, `--name` (another name than the one the description
gives), `--domain`, `--route "POST /orders/:id"`, `--event <event>` or `--new-event <service>:<topic>:<Event>` and `--access`.
`--domain` is required as soon as the features have folders, as the question is then asked in a terminal.
A use case names no actor. In a project that declares none yet, `generate use-case` says how to declare one.

An actor is declared apart, with `generate actor <name> --kind <nature>`. Write it as your phrases name it.
`generate actor 'order manager' --kind Service` writes `actors/order-manager.actor.ts`, listed as
`'order manager': OrderManager`, the name `{actor}` matches in your sentences and the type of a placeholder such as
`{manager:order manager}`. An anonymous visitor (`--kind Anonymous`) has no class of its own, so `init.ts` lists it as
`visitor: Actors.Anonymous`. A name `init.ts` already lists is refused, and nothing is written.

Common options:

- `--root <dir>`: where to look for `semantics/`. `generate` searches a few levels down for the
  folder holding `init.ts`. In a project without one, it starts `<root>/semantics/`, so pass
  `--root test/integration` from the project root.
- `--dry-run`: print what would be created or updated, with the content, and write nothing.
- `--infra <back|front>` and `--base-url <url>`: used only when the project has no `init.ts` yet.
  `generate` then starts one (infrastructure and base URL only, without families) before adding
  its declaration.

**In a terminal**, any value you leave out is asked for, with menus for the actor nature, the
system family, the domain and the database view. **Outside a terminal**, `generate` asks nothing.
A required value that is missing (`--description`, `--route` or `--event`, `--access` for a use case, `--kind` for an actor,
`--db` for a table, `--route` for a page, `--infra` when there is no `init.ts`) makes it fail, naming the option. Optional values take their
default: family `ExternalAPI`, no domain, store `mongo` when MongoDB is the only database driver the project installs
and `sql` otherwise, base URL `http://localhost:3000` (back) or
`http://localhost:4200` (front). Run `semantic-cucumber generate` without arguments to print the
usage.

`generate` never overwrites a file: if the file already exists, nothing is written and it exits with 1. When it
cannot edit `init.ts` safely (no `initSemantics({ … })` call it recognises), it writes the
declaration and prints the two lines to add by hand. It names each file from the folder you run it in, whatever
`--root` says.

It writes the declaration and warns, with ⚠, when the suite lacks what makes it work: a page in a suite whose
`init.ts` is built on `back()`, which opens no browser; a table while `init.ts` declares no `withDatabase`.

### The generated files

A use case (`generate use-case --description "Cancel an order" --domain ordering
--route "DELETE /orders/:id" --access authenticated`): each `:segment` of the route is a
key of the input `exec` receives, no actor is passed to it, and the call sends nothing more until you say what it sends.

```ts
import { UseCases } from '@semantic-cucumber/cucumber';

export const cancelOrder = UseCases.create({
  description: 'Cancel an order',
  http: {
    route: { method: 'DELETE', path: '/orders/:id' },
    access: 'authenticated',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});
```

An actor (`generate actor customer --kind Human`):

```ts
import { Actors } from '@semantic-cucumber/cucumber';

export class Customer extends Actors.Human {}
```

A database view (`generate table orders --db orders --domain ordering`, then
`generate table order_lines --db orders`):

```ts
import { Systems, table } from '@semantic-cucumber/system';

export type OrdersRow = Record<string, unknown>;

export type OrderLinesRow = Record<string, unknown>;

class OrdersDb extends Systems.SqlDatabase.with({
  name: 'db:orders',
  tables: {
    orders: table<OrdersRow>('orders'),
    orderLines: table<OrderLinesRow>('order_lines'),
  },
}) {}

export const ordersDb = new OrdersDb();
```

The view is a class so that its `reset()` and its setup helpers have a place to be written. The row
types are placeholders: replace them with the columns you read. With `--store mongo`, the view
extends `Systems.DocumentDatabase` and declares `collections` with `collection<…>(…)`.

A system of operations (`generate system payment-api`):

```ts
import { Systems } from '@semantic-cucumber/system';

export const paymentApi = Systems.ExternalAPI.create({
  name: 'payment-api',
  operations: {},
});
```

With `--with-behaviour`, the system is a class
(`class X extends Systems.<Family>.with({ … }) {}`, then `export const x = X.create();`), so that
it can carry methods of its own.

With `--mount-path api/payments`, the path that follows the address of the mocks for the system during
the tests is written beside it, into the `semantic-cucumber.json` of the folder the command runs from:

```json
{
  "mocks": {
    "mountPoints": {
      "payment-api": { "at": "/api/payments" }
    }
  }
}
```

A page (`generate page catalog --route /catalog --scope main --access public`):

```ts
import { UI } from '@semantic-cucumber/cucumber';

export const CatalogPage = UI.page({
  route: '/catalog',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Catalog',
  elements: {},
});
```

### What neither command writes

`init` and `generate` never write use cases, events, `steps/` or the `.feature`
files. Use cases, events and step definitions are written by hand: see [Reference](reference.md).

Only `init` on a suite that already runs writes outside `semantics/`: `semantic-cucumber.json` when the project
has none, the Cucumber configuration file or the npm scripts it patches, and a `test:integration:semantic`
script ([reference](reference.md#init)). Its patched commands give the report formatter a destination,
`reports/.semantic-report.stream`: Cucumber requires one per formatter (without it, the formatter would take
stdout, and Cucumber would drop your own `pretty`). The file stays empty, since the report goes to
`reports/semantic-report.html` and the trace to `reports/semantic-exec.json`; Cucumber creates it at each run.
Leave it out of version control with the rest of `reports/`.
A `cucumber-js` typed by hand reads the configuration file, not the scripts. It loads `semantics/` but writes no
report unless it adds the same formatter, and the run then ends on a line that says so (not in a parallel run). `semantic-cucumber run` always
writes it.
