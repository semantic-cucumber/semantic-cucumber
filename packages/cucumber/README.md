# semantic-cucumber

Cucumber tests that know what they test.

[Website](https://semantic-cucumber.dev) · [Documentation](https://semantic-cucumber.dev/docs) ·
[Tutorials](https://semantic-cucumber.dev/tutorials/start-from-scratch) ·
[VS Code extension](https://marketplace.visualstudio.com/items?itemName=semantic-cucumber.semantic-cucumber-vscode) ·
[GitHub](https://github.com/semantic-cucumber/semantic-cucumber)

Write your Cucumber steps with semantic-cucumber to observe how your application behaves during integration tests.
After a run, the library reports unchecked effects in declared systems, expected cases with no scenario, and
dependencies whose failure has not been tested. It also generates documentation of your use cases from the test results.

```gherkin
Scenario: A signed-in customer orders, and the stock is reserved
  Given inventory can reserve the stock
  When the customer orders 2 units of "mug-blue"
  Then the customer receives 201
  And an order of 2 "mug-blue" is recorded as "CONFIRMED"
```

During a run, the library observes the customer's call, the mock response and the rows written by the service.
The report groups the observed outcomes and effects by use case and identifies effects that no step checks. With the
optional `@semantic-cucumber/otel` instrumentation, it also shows the sequence of calls for each scenario.

- [Get started](#get-started) — a first green scenario, then a real one
- [Concepts](https://semantic-cucumber.dev/docs/concepts/from-sentences-to-meaning) — actors, use cases, systems, side effects and states
- [Command line](https://semantic-cucumber.dev/docs/reference/command-line) and [configuration](https://semantic-cucumber.dev/docs/reference/configuration) — the CLI, `semantic-cucumber.json`
- [Testing a front end](https://semantic-cucumber.dev/docs/test-a-front/wiring-the-browser) — pages, elements, gestures, the browser
- [Project structure](https://semantic-cucumber.dev/docs/start/project-structure) — where files go, what `init` and `generate` write
- [Writing your own engine](https://semantic-cucumber.dev/docs/extend/writing-an-engine) — a database or a message bus the library does not ship

## Get started

This walkthrough takes you through a first passing scenario for an `orders` HTTP service. Its `POST /orders` route
creates an order. To use your own service, replace the URLs, routes and names in the examples. You need Node.js 22
or later, TypeScript 5.4 or later, and a running service.

### 1. Install

```bash
npm init -y && npm pkg set type=module
npm install --save-dev @semantic-cucumber/cucumber @semantic-cucumber/system @cucumber/cucumber \
  tsx typescript @types/node
```

`@semantic-cucumber/system` is a required peer dependency, so install it alongside `@semantic-cucumber/cucumber` in
the same command. If `npx` cannot find the local `semantic-cucumber` binary, use `npx --no-install semantic-cucumber
…` to prevent it from installing an unrelated package of that name from the registry. To use a database or message
bus, install its client as well (see the [full table](https://semantic-cucumber.dev/docs/start/installation)).

The following `tsconfig.json` lets TypeScript check the generated files:

<!-- get-started: tsconfig.json -->
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["semantics", "steps"]
}
```

### 2. Declare the actor, and the use case it plays

```bash
npx semantic-cucumber generate actor customer --kind Human --infra back --base-url http://localhost:3000
npx semantic-cucumber generate use-case --description "Place an order" --route "POST /orders" --access restricted
```

The commands create `semantics/actors/customer.actor.ts` and `semantics/use-cases.ts`. Because the project does not
yet have a `semantics/init.ts` file, they also create one to configure the library for the service:

<!-- get-started: generated semantics/init.ts -->
```ts
import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';

const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' });

initSemantics({
  infra,
  actors: { customer: Customer },
});
```

The generated use case is named `placeOrder`, based on its description. In a terminal, you can run `npx
semantic-cucumber generate use-case` without these options to provide the information through menus. To set up a
whole suite, use `npx semantic-cucumber init`.

### 3. Say what the use case sends

The generated `exec: (http) => http.call()` sends no request body. Update it to receive the product and quantity
from the scenario as an object after `http`, then pass those values as the request body. Any actor can perform the
use case, and the service decides whether to allow the request.

Edit `semantics/use-cases.ts`:

<!-- get-started: semantics/use-cases.ts -->
```ts
import { UseCases } from '@semantic-cucumber/cucumber';

export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    route: { method: 'POST', path: '/orders' },
    access: 'restricted',
    exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }),
  },
});
```

### 4. A first green scenario

`features/place-order.feature`:

<!-- get-started: features/place-order.feature -->
```gherkin
Feature: Place an order

  Scenario: A signed-out customer cannot order
    Given the customer is not signed in
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 401
```

`steps/ordering.steps.ts`:

<!-- get-started: steps/ordering.steps.ts -->
```ts
import { Given, Then, When } from '@semantic-cucumber/cucumber';

import { placeOrder } from '../semantics/use-cases';

Given.ActorSignedOut('(the ){actor} is not signed in');

When.ActorPerforms('(the ){customer} orders {quantity:int} unit(s) of {sku:string}', ({ customer, quantity, sku }) =>
  customer.performs(placeOrder, { sku, quantity }),
);

Then.HttpStatus('(the ){actor} receives {int}');
```

Each step is declared by **what it means**. `Given.ActorSignedOut` sets the actor's authentication,
`When.ActorPerforms` is the use case played, and `Then.HttpStatus` reads its outcome. When a
step uses a callback, it receives the placeholder values in an object, with one key per name. The library creates
the `customer` actor the first time a step names it, so no separate introduction is needed. See
[placeholders](https://semantic-cucumber.dev/docs/steps/placeholders).

```bash
npx semantic-cucumber run
```

```
…
Coverage
  Cases proven: 1 of 3 expected (33.3%), over 1 use case.
  2 cases missing in 1 use case:
    Place an order   2 missing: nominal, forbidden (403)
…
✔ 1 scenario passed
Your report: http://localhost:4242/open?to=/projects/shop/#…
```

`run` executes the suite, writes the report under `reports/` and serves it in the background. The summary compares
the cases covered by the run with those expected for the use case. This scenario covers the unauthenticated case
(401). The nominal case and the forbidden case (403) remain to be tested.

### Next

<!-- night-review:start message-rename -->
- **The same service, to the end**: sign the customer in, mock the external APIs it calls, and check the order it
  records. The [Start from scratch](https://semantic-cucumber.dev/tutorials/start-from-scratch) tutorial follows it
  on a demo you clone.
- Start and stop the service and its infrastructure from `run`, and play the same suite on several engines:
  [`semantic-cucumber.json`](https://semantic-cucumber.dev/docs/reference/configuration) and
  [stacks](https://semantic-cucumber.dev/docs/run/stacks).
- Messages, message buses, caches, mailboxes: [systems](https://semantic-cucumber.dev/docs/systems/message-buses). A front end: [testing a front end](https://semantic-cucumber.dev/docs/test-a-front/wiring-the-browser).
<!-- night-review:end -->

## You already have a Cucumber suite

Your scenarios keep running as they do, and you migrate them one at a time. From the root of the suite:

```bash
npm install --save-dev @semantic-cucumber/cucumber @semantic-cucumber/system
npx --no-install semantic-cucumber init
```

`init` finds your features, your steps, your loader and the variables your support files read. It writes
`semantics/init.ts`, makes your suite load `semantics/` before your steps, and attaches your step files. It also adds
`npm run test:integration:semantic`, which plays the scenarios tagged `@semantic`. `--dry-run` shows what it would
write. It asks the name of the project, shown in the reports. In a script, give it with `--name`. A suite that drives a browser needs `@semantic-cucumber/system`, and `@semantic-cucumber/playwright` to drive it with Playwright.

Use the steps in the walkthrough above to migrate a first scenario. Tag it `@semantic`, then run it with
`npm run test:integration:semantic`. Before planning the rest of the migration, consider the following:

- **The suite's timing changes.** The library's hooks run around every scenario, migrated or not, and a race no
  test showed may now show.
- **A migrated scenario's Gherkin is rewritten.** A generic phrase that names a route and a status says neither who
  acts nor what is done. A migrated scenario says it in words of the domain. On a large suite, this rewriting is the
  first cost.
- **One `When` per scenario.** When two steps of a scenario each play a use case, the scenario is left out of the
  case, route and dependency measures.
- **The first domain adds code, the migrated suite is shorter.** The first domain declares the external APIs, the use
  cases and the views of the databases that the next ones reuse. Once the suite is migrated, it is shorter than before.
  On demo-shop, the steps go from 1,000 to 690 lines, and the support code each service copied is gone
  ([the comparison](https://semantic-cucumber.dev/blog/what-it-changes-in-your-test-code)).

The site walks through it: [branching a suite](https://semantic-cucumber.dev/docs/adopt/branching-a-suite),
[migrating scenarios](https://semantic-cucumber.dev/docs/adopt/migrating-scenarios), and the
[Migrate a first scenario](https://semantic-cucumber.dev/tutorials/migrate-first-scenario) tutorial.


## Supported environments

Each release is installed from its archives into twelve test projects. The projects cover the configurations
listed below and run with Cucumber alone and with `semantic-cucumber run`. The table describes the configurations
covered, not every possible combination of them:

| | |
|---|---|
| Node.js | 22, 24, 26 |
| Project | ES modules or CommonJS: the packages ship both builds |
| TypeScript | 5.4 or later, TypeScript 7 included, through tsx, ts-node (CommonJS), Node's own type stripping, or compiled to JavaScript |
| `moduleResolution` | `nodenext`, `bundler`, `node10` |
| Package manager | npm, pnpm |
| Cucumber | 10 and later |

`semantic-cucumber run` registers tsx when the project has it; without tsx, a Node that strips types loads the
steps itself, provided their relative imports name the `.ts` file. pnpm runs no install script it was not
told to: with tsx, allow the build of its `esbuild` (`allowBuilds` in `pnpm-workspace.yaml`).

Install the database and message-bus clients needed by your project. The table lists their minimum supported
versions and the versions checked against each engine:

| Client | From | Tested up to | Engine checked |
|---|---|---|---|
| `mysql2` | 3.0.0 | 3.x | MySQL 8 |
| `pg` | 8.0.3 | 8.x | PostgreSQL 16 |
| `mongodb` | 6.0.0 | 7.x | MongoDB 7 |
| `redis` | 4.0.0 | 6.x | Redis 7 |
| `amqplib` | 0.10.6 | 2.x | RabbitMQ 4 |
| `@confluentinc/kafka-javascript` | 1.4.0 | 1.x | Kafka 3.9 |
| `socket.io-client` | 4.0.0 | 4.x | socket.io 4 server |

A run refuses a client older than its line, naming the version it found: some older ones never answer instead
of failing. A client of a newer major than the one tested is loaded, with a warning once per run: nothing is known
to break, only nothing has been checked; if that system fails where it should not, install the tested major. Kafka's client is native: on Node 22 and 24 it downloads a binary, on Node 26 its authors publish none
yet and installing it compiles one, which takes minutes and a C++ toolchain. With pnpm, allow its build as for
esbuild.

Recent versions of `mysql2` refuse to sign in to MySQL 8 with a password when the connection has no TLS
(`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`). For a local test database, allow it in the URL:
`mysql://user:password@localhost:3306/shop?allowPublicKeyRetrieval=true`. For a remote one, connect over TLS: the
refusal protects the password from anyone on the network.

The instrumentation and the browser client are checked the same way, on each Node and package manager, from ES
modules and from CommonJS, at the lowest and the newest versions of what they take:

| Package | Takes | Checked |
|---|---|---|
| `@semantic-cucumber/otel` | `@opentelemetry/api` 1.4.1 to 1.10, `@opentelemetry/core` 2 and 3 | a service `semantic-cucumber run` starts instrumented, writing to MySQL: each scenario has its sequence |
| `@semantic-cucumber/playwright` | `@playwright/test` 1.42 and later | a page driven in Chromium: each scenario has its replay |

With pnpm, refuse the install script of `protobufjs`, which OpenTelemetry's exporters pull in (see otel's README).

Keep `@semantic-cucumber/system` and `@semantic-cucumber/cucumber` at the same version. npm normally refuses
incompatible versions. pnpm and npm with `--legacy-peer-deps` may install them with a warning instead. In that case,
the run refuses to start and reports both versions.

Use either `import` or `require` to load the library within a project. Mixing the two can load two copies of the
library and lead to errors that do not identify the cause.

Not covered yet: Yarn Plug'n'Play, and TypeScript 7, which has no JavaScript API for ts-node to use.
