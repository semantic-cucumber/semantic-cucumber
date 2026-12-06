# Start from scratch with Semantic Cucumber

The project of the tutorial *Start from scratch with Semantic Cucumber*: a small service, `orders`, and an empty
folder where you write its first integration tests.

`POST /orders`, with a customer's bearer token, reads the price of a product from an external API (`catalog`), asks a
second one (`inventory`) to reserve the stock, and records the order in a MySQL database, `shop`.

## What you need

Node.js 22 or later, and Docker.

## Start the shop

```bash
docker compose up -d --wait
npm install
```

`orders` listens on `http://localhost:3000`, MySQL on `localhost:3306` (user `root`, no password), and a WireMock
server on `http://localhost:8080` plays `catalog` and `inventory`. These are the addresses `semantic-cucumber init`
offers by default: there is nothing to configure.

Then follow the tutorial from *Install the library*. This folder is where you work until the end.

## What is where

| | |
|---|---|
| `semantics/tokens.ts` | signs a customer's token the way the shop does; on your own service, this file is yours |
| `openapi.json` | the routes of the shop: the report counts which of them the tests play |
| `app/` | the shop itself, built and started by Docker; you never need to open it |
| `docker-compose.yml` | the service, its database and the mock server |

## The finished tutorial

The `solution` branch holds the project at the end of the tutorial, both scenarios green:

```bash
git switch solution
npm install
npx semantic-cucumber run
```

## Pre-release

The `@semantic-cucumber/*` packages are not published on npm yet. Until they are, install the library from the package
archives you were given, in place of the tutorial's command:

```bash
npm install --save-dev <archives>/semantic-cucumber-cucumber-*.tgz <archives>/semantic-cucumber-system-*.tgz \
  @cucumber/cucumber tsx typescript @types/node
```
