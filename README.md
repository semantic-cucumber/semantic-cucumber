<p align="center">
  <img src="packages/cucumber/assets/logo-semantic-cucumber.png" alt="semantic-cucumber" width="120">
</p>

# semantic-cucumber

Cucumber tests that know what they test.

[Website](https://semantic-cucumber.dev) · [Documentation](https://semantic-cucumber.dev/docs) ·
[Tutorials](https://semantic-cucumber.dev/tutorials/start-from-scratch) ·
[npm](https://www.npmjs.com/package/@semantic-cucumber/cucumber) ·
[VS Code extension](https://marketplace.visualstudio.com/items?itemName=semantic-cucumber.semantic-cucumber-vscode) ·
[GitHub](https://github.com/semantic-cucumber/semantic-cucumber)

Write your Cucumber steps with semantic-cucumber to observe how your application behaves during integration tests.
After a run, the library reports unchecked effects in declared systems, expected cases with no scenario, and
dependencies whose failure has not been tested. It also generates documentation of your use cases from the test results.

![A use case in the report: the customer who cancels an order, the table the service read, and the four effects the scenario left, each linked to the step that checks it](.github/readme/report-use-case.png)

It works on top of Cucumber.js and TypeScript, for back-end services as well as front ends driven with Playwright.

This is version 0.1. An existing suite runs unchanged once the library is installed, and you migrate its scenarios
one at a time. Measurements
cover the scenarios migrated to semantic-cucumber steps.

## From a scenario to what it misses

Here are two scenarios of an online shop, written in plain Gherkin:

```gherkin
Feature: Place an order

  Scenario: A signed-out customer cannot order
    Given the customer is not signed in
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 401

  Scenario: A signed-in customer orders, and the stock is reserved
    Given the catalog sells "mug-blue" at 12.90
    And inventory can reserve the stock
    When the customer orders 2 units of "mug-blue"
    Then the customer receives 201
    And an order of 2 "mug-blue" is recorded as "CONFIRMED"
    And inventory is asked to reserve 2 "mug-blue"
```

Both pass, and plain Cucumber would stop there. `semantic-cucumber run` goes on:

```text
2 scenarios (2 passed)
9 steps (9 passed)
…
Coverage
  Cases proven: 2 of 3 expected (66.7%), over 1 use case.
  1 case missing in 1 use case:
    Place an order   1 missing: forbidden (403)

Never tested with a dependency down
  Place an order   catalog (read), inventory (read and written)
…
✔ 2 scenarios passed
Your report: http://localhost:4242/open?to=/projects/shop/#…
```

The scenarios do not cover a forbidden request or a failure of the catalog. The library identifies these gaps from
the use case's access declaration and the external APIs the steps use. The report presents them as questions
for the team:

![The business questions of the report: what happens if catalog or inventory is unavailable, and who is not allowed to order](.github/readme/report-questions.png)

The library also reports writes to declared tables, collections, caches and topics that no effect phrase checks. It
identifies mocks set up by a scenario that the service never called. The report names the scenarios concerned, the
effect phrase to add for an unchecked write, and the possible causes of a mock never called.

## Document behavior from test runs

The report describes each use case from the scenarios that exercise it: the actor, the systems involved, and the
observed effects, with links to the steps that check them.

With the optional `@semantic-cucumber/otel` instrumentation, it can also show the calls made by the service in their
observed order:

![The sequence of a cancelled order: the service reads the order, asks inventory to release the stock, updates the order, records it in the audit trail and publishes the news on Kafka](.github/readme/report-sequence.png)

The report includes a rights matrix based on the tests. For front-end suites, it can replay scenarios gesture by
gesture from the DOM captured during the run.

You can browse the report of a demo shop with seven services, including a front end, on the
[website](https://semantic-cucumber.dev).

## Define semantic steps

The scenarios use ordinary Gherkin. Their step definitions use semantic-cucumber operations to describe what each
step does.

Here are three definitions from the order example:

```ts
import { Given, Then, When } from '@semantic-cucumber/cucumber';

import { placeOrder } from '../semantics/use-cases';
import { inventory } from '../semantics/systems/inventory';
import { shopDb } from '../semantics/systems/shop.db';

Given.Fact('inventory can reserve the stock').applyIn(inventory.reserveStock, (reserveStock) =>
  reserveStock.succeedsWith(200, { outcome: 'RESERVED' }),
);

When.ActorPerforms('(the ){customer} orders {quantity:int} unit(s) of {sku:string}', ({ customer, quantity, sku }) =>
  customer.performs(placeOrder, { sku, quantity }),
);

Then.Fact('an order of {quantity:int} {sku:string} is recorded as {status:string}').createdIn(
  shopDb.tables.orders,
  (created, { quantity, sku, status }) => created.should.contain({ sku, quantity, status }),
);
```

- `Given.Fact` configures the response of the mocked inventory operation.
- `When.ActorPerforms` executes the `placeOrder` use case with the customer's credentials. The use case declaration
  provides its route and access requirements.
- `Then.Fact` checks the rows created during the `When`. A matching order left in the table by an earlier scenario
  cannot make this assertion pass.

Databases, external APIs and use cases are declared in a `semantics/` folder and reused across scenarios.
`semantic-cucumber generate` writes most of these declarations for you.

## Getting started

You need a supported version of Node.js, TypeScript and Cucumber. See [Requirements](#requirements) for the complete
list.

Install the packages and initialize the suite:

```bash
npm install --save-dev @semantic-cucumber/cucumber @semantic-cucumber/system @cucumber/cucumber tsx typescript @types/node
npx semantic-cucumber init
```

`init` asks about your application, actors, databases and external APIs, then writes the suite declarations.

Choose a tutorial to continue with a working example:

- [Start from scratch](https://semantic-cucumber.dev/tutorials/start-from-scratch) with a back-end service.
- [Migrate a first scenario](https://semantic-cucumber.dev/tutorials/migrate-first-scenario) from an existing
  Cucumber suite.
- [Test a first screen](https://semantic-cucumber.dev/tutorials/test-a-front) with Playwright.

The [main package README](packages/cucumber/README.md) walks through the order example up to a first green scenario. The
[documentation](https://semantic-cucumber.dev/docs) covers the API and command line.

## Adopt it in an existing suite

You can migrate one scenario at a time.

The library re-exports `@cucumber/cucumber`, and its `Given`, `When` and `Then` register steps as Cucumber does. You
can therefore start by changing the imports in a step file. Until `initSemantics` is called, the library installs
nothing.

For a step definition shared with scenarios that have not yet been migrated, keep its existing implementation in
`.forLegacyScenarios(…)`. The report can measure a scenario once all its steps have been migrated.

Migration adds test code: systems, use cases and domain steps need declarations. The
[migration tutorial](https://semantic-cucumber.dev/tutorials/migrate-first-scenario) shows the process on an existing
suite.

## Supported systems

A back-end suite calls your service over HTTP or sends it messages. The library can observe the following systems:

| System | Engines |
|---|---|
| Databases | MySQL, PostgreSQL, MongoDB |
| Cache | Redis |
| Message buses | Kafka, RabbitMQ |
| External APIs | Mocked with [WireMock](https://wiremock.org) |
| Push to clients | WebSocket, Server-Sent Events, socket.io |

The library loads an engine client only when its URL scheme is used. To add another engine, follow the contract described
in [writing your own engine](https://semantic-cucumber.dev/docs/extend/writing-an-engine).

For front-end suites, the library drives a browser with [Playwright](https://playwright.dev). You declare pages and
their contents, then mock API calls in the browser, or point the app at a WireMock server. You can also push WebSocket
messages to the page.

## Requirements

| | |
|---|---|
| Node.js | 22, 24, 26 |
| TypeScript | 5.4 or later, TypeScript 7 included, through tsx, ts-node (CommonJS), Node's own type stripping, or compiled to JavaScript |
| Cucumber | 10 or later |
| Modules | ES modules or CommonJS |
| Package manager | npm, pnpm |

The [supported environments](packages/cucumber/README.md#supported-environments) list the database and message-bus
client versions tested with the library.

## Packages

<!-- night-review:start j5 -->

| Package | Role |
|---|---|
| [`@semantic-cucumber/cucumber`](packages/cucumber) | Steps, actors, use cases, command line and report |
| [`@semantic-cucumber/system`](packages/system) | Back-end test infrastructure and observed systems |
| [`@semantic-cucumber/playwright`](packages/playwright) | Browser support for front-end suites |
| [`@semantic-cucumber/otel`](packages/otel) | Optional service instrumentation for sequence diagrams |
| [`@semantic-cucumber/replay`](packages/replay) | Screen capture for a browser client of your own |

<!-- night-review:end -->

The [VS Code extension](https://marketplace.visualstudio.com/items?itemName=semantic-cucumber.semantic-cucumber-vscode)
shows the systems used by each step and the use case exercised by each scenario without running the suite.

## Repository

```text
packages/cucumber        Library, command line and report
packages/system          System definitions and drivers
packages/playwright      Browser support
packages/otel            OpenTelemetry instrumentation
packages/replay          Capture and replay of front-end scenarios
packages/sequence-format Internal format shared by otel and cucumber
apps/demo-shop           Demo services and their semantic suites
examples                 External engine and technical examples
tools                    Maintainer tools
```

## Development

Use Node.js 22.22.3, 24.15 or 26, or a later version of one of these lines: the tests run on them, and Angular takes nothing older. Run these commands from the repository root:

```bash
npm install
npm test
```

`npm test` builds the packages, checks their types, then plays the unit tests, the guards and the integration tests.
Before a release, with Docker started, `npm run test:release` plays everything. Each part also runs alone:

| Command | What it checks | In `npm test` | In `test:release` |
|---|---|---|---|
| `npm run typecheck` | The types of every project, four at the same time | yes | yes |
| `npm run test:unit` | The code, without a child process | yes | yes |
| `npm run test:guards` | The screens of the report, on whole reports | yes | yes |
| `npm run test:integration` | The built output, and Cucumber run in a child process: `*.integration.test.ts`. Alone, it also starts a WireMock with Docker | without WireMock | yes |
| `npm run test:paths` | Every answer given to the editor's assistant that writes step definitions: `*.paths.test.ts` | a sample | yes |
| `npm run test:paths:gaps` | That no answers lead to the definitions the assistant is known not to write: `*.gaps.test.ts` | the closest answers | yes |
| `npm run test:services` | The integration tests that need a real database, broker or mock server | no | yes |
| `npm run test:report` | The report of the demo and bench suites, played with their containers | no | yes |
| `npm run test:timing` | The time the editor takes to answer on a large suite of yours, named by `SEMANTIC_REFERENCE_CORPUS` and `SEMANTIC_REFERENCE_FEATURE`; skipped without them | no | no |

The packages import each other through their built output in `dist/`, which is not committed: build them once after
installing, and again after changing a package another one imports. `npm run build` builds the packages in the order
they depend on each other, the order of `workspaces` in `package.json`. `test:integration`, `test:paths`,
`test:paths:gaps` and `test:services` build first; `typecheck`, `test:unit`, `test:guards` and `test:report` use the last
build.

The tests of the assistant take minutes. Run `test:paths` after changing the assistant or the steps of `apps/demo-shop`,
and `test:paths:gaps` after changing the list of what it does not write, in `known-gaps.ts`.

`test:services` raises the containers, runs the tests, then removes the containers and their data.

Vitest already shares the test files among the cores: playing several of these commands at the same time gains little.
Never do so with two that build, which write the same `dist/`, nor with `test:services` and `test:report`, which use
containers on fixed ports.

The README images come from two reports. The first is the report of `apps/demo-shop/orders` played with its service
traced, so that it holds the sequence diagrams. The second is the one `npm run ti` produces in
`apps/demo-shop/get-started`. To capture them again after a report change:

```bash
npx tsx tools/report-mutations/traced-run.ts apps/demo-shop/orders
node tools/readme-captures/capture.mjs apps/demo-shop/orders/reports/semantic-report.html apps/demo-shop/get-started/reports/semantic-report.html
```

## License

[MIT](LICENSE)
