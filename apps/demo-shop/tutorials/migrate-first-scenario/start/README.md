# Migrate my first scenario

The project of the tutorial *Migrate my first scenario*: a small service, `orders`, and the Cucumber suite a team
wrote for it, without Semantic Cucumber. You branch the library into this suite and migrate a first scenario, while
the others keep running as they do.

`POST /orders`, with a customer's bearer token, reads the price of a product from an external API (`catalog`), asks a
second one (`inventory`) to reserve the stock, and records the order in a MySQL database, `shop`.

## What you need

Node.js 22 or later, and Docker.

## Start the shop and play the suite

```bash
docker compose up -d --wait
npm install
npm run test:integration
```

Four scenarios pass. `orders` listens on `http://localhost:3000`, MySQL on `localhost:3306` (user `root`, no
password), and a WireMock server on `http://localhost:8080` plays `catalog` and `inventory`.

Then follow the tutorial from *Install*.

## The suite as it stands

| | |
|---|---|
| `test/integration/features/` | the scenarios: routes and statuses, in the words of HTTP |
| `test/integration/steps/` | step definitions written with regular expressions |
| `test/integration/support/` | the glue: environment variables, database helpers, a WireMock client, a World |
| `test/integration/wiremock/mappings/` | the mock answers, reloaded before each scenario |
| `openapi.json` | the routes of the shop: once the library is branched, the report counts which of them the tests play |
| `app/` | the shop itself, built and started by Docker; you never need to open it |

## The finished tutorial

The `solution` branch holds the suite at the end of the tutorial: one scenario migrated, the three others unchanged,
all green.

```bash
git switch solution
npm install
npm run test:integration
npm run test:integration:semantic
```

## Pre-release

The `@semantic-cucumber/*` packages are not published on npm yet. Until they are, install the library from the package
archives you were given, in place of the tutorial's command:

```bash
npm install --save-dev <archives>/semantic-cucumber-cucumber-*.tgz <archives>/semantic-cucumber-system-*.tgz
```
