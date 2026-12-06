# Test my first screen with Semantic Cucumber

The project of the tutorial *Test my first screen*: a small web shop, the storefront, and an empty folder where you
write its first tests in the browser.

The storefront lists the products the `catalog` API has on sale, and keeps its cart for signed-in customers. It
calls its services under `/api`: the tests answer in their place, from the browser.

## What you need

Node.js 22 or later. No Docker: the services are played by the tests.

## Start the shop

```bash
npm install
npm start
```

The storefront answers on `http://localhost:4200`, the address `semantic-cucumber init` offers by default. Its
catalog stays empty: no service answers it until a test does.

Keep it running, and follow the tutorial from *Install the library* in a second terminal. This folder is where you
work until the end.

## What is where

| | |
|---|---|
| `app/` | the storefront itself, served by `npm start`; you never need to open it |
| `tsconfig.json` | checks `test/integration/`, where your tests go |

## The finished tutorial

The `solution` branch holds the project at the end of the tutorial, both scenarios green:

```bash
git switch solution
npm install
npx playwright install chromium
npm start
```

then, in a second terminal:

```bash
npx semantic-cucumber run
```

## Pre-release

The `@semantic-cucumber/*` packages are not published on npm yet. Until they are, install the library from the package
archives you were given, in place of the tutorial's command:

```bash
npm install --save-dev <archives>/semantic-cucumber-cucumber-*.tgz <archives>/semantic-cucumber-system-*.tgz \
  <archives>/semantic-cucumber-playwright-*.tgz @playwright/test @cucumber/cucumber tsx typescript @types/node
```
