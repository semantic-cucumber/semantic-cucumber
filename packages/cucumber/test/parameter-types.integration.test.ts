import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { packageBin } from './fixtures/package-bin';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * A `Then.Fact` phrase using a suite's own parameter type must be
 * matched before the scenario, or its system is never watched and the Then fails on a false lead.
 * Only a real Cucumber run proves it: the types live in Cucumber's registry, not in the lib's.
 * Types are defined after `initSemantics`, and imported from `@cucumber/cucumber` directly.
 */
const project = path.join(here, '.parameter-types');

const STEPS = `import { defineParameterType } from '@cucumber/cucumber';
import { Actors, Then, When, initSemantics } from '@semantic-cucumber/cucumber';

class Customer extends Actors.Human {}

initSemantics({ actors: { customer: Customer } });

const orderHistories = new Map<string, string[]>();
const snapshot = () => JSON.stringify([...orderHistories]);
const orderHistory = {
  name: 'orderHistory',
  form: 'state' as const,
  mark: async () => snapshot(),
  since: async (before: string) => ({ before: JSON.parse(before), after: JSON.parse(snapshot()) }),
};

defineParameterType({ name: 'shop', regexp: /[A-Z]\\w+ Store/, transformer: (value: string) => value });
defineParameterType({ name: 'product', regexp: /mug|teapot/, transformer: (value: string) => value });

When.ActorPerforms('the {actor} adds a {product} to the order history of {shop}', ({ product, shop }) => {
  orderHistories.set(shop, [...(orderHistories.get(shop) ?? []), product]);
});

Then.Fact('the order history of {shop} now holds a {product}').changedIn(orderHistory, (delta, { shop, product }) =>
  delta.should.satisfy((history: { after: [string, string[]][] }) => {
    const products = new Map(history.after).get(shop) ?? [];
    if (!products.includes(product)) throw new Error(\`no \${product} for \${shop}\`);
  }),
);
`;

const FEATURE = `Feature: Order history

  Scenario: A product is added to a shop's order history
    When the customer adds a mug to the order history of Acme Store
    Then the order history of Acme Store now holds a mug
`;

const MANIFEST = `{
  "name": "projet-a-types-de-parametres",
  "private": true,
  "type": "module",
  "devDependencies": { "@cucumber/cucumber": "^11.0.0" }
}
`;

function write(relative: string, content: string): void {
  const full = path.join(project, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

describe('an effect phrase with a parameter type of the suite', () => {
  let stdout = '';

  beforeAll(async () => {
    fs.rmSync(project, { recursive: true, force: true });
    write('package.json', MANIFEST);
    write('features/order-history.feature', FEATURE);
    write('features/steps.ts', STEPS);
    write(
      'cucumber.json',
      JSON.stringify({ default: { paths: ['features/**/*.feature'], import: ['features/steps.ts'] } }),
    );

    const result = await run(...packageBin('@cucumber/cucumber', 'cucumber-js', []), {
      cwd: project,
      env: { ...process.env, NODE_OPTIONS: '--import tsx' },
    }).catch((error: { stdout?: string }) => ({ stdout: error.stdout ?? '' }));
    stdout = result.stdout;
  }, 60_000);

  afterAll(() => {
    fs.rmSync(project, { recursive: true, force: true });
  });

  it('watches its system and goes green', () => {
    expect(stdout).not.toContain('was not watched');
    expect(stdout).toContain('1 scenario (1 passed)');
  });
});
