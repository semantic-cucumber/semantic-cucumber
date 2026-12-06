import type { ProjectFiles } from './scratch-project';

const TYPESCRIPT_CONFIGURATION = `{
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
`;

const PLACE_ORDER_FEATURE = `Feature: Place an order

  Scenario: A customer places an order for an item in stock
    Given the item "SKU-1" is in stock
    When the customer orders "SKU-1"
    Then the order for "SKU-1" is accepted
`;

const ORDERING_STEPS = `import { Given, Then, When } from '@cucumber/cucumber';

const stock = new Set<string>();
const accepted = new Set<string>();

Given('the item {string} is in stock', (sku: string) => {
  stock.add(sku);
});

When('the customer orders {string}', (sku: string) => {
  if (stock.has(sku)) accepted.add(sku);
});

Then('the order for {string} is accepted', (sku: string) => {
  if (!accepted.has(sku)) throw new Error(\`The order for \${sku} was not accepted.\`);
});
`;

const APPLICATION_ADDRESS_SUPPORT = `export const applicationBaseUrl = process.env['APP_BASE_URL'] ?? 'http://localhost:3000';
`;

function manifest(scripts: Readonly<Record<string, string>>): string {
  return `${JSON.stringify(
    { name: 'shop-tests', private: true, type: 'module', scripts, devDependencies: { '@cucumber/cucumber': '^11.0.0' } },
    null,
    2,
  )}\n`;
}

export const CUCUMBER_THROUGH_ITS_BIN = "NODE_OPTIONS='--import tsx' cucumber-js features --import 'steps/**/*.ts'";
export const CUCUMBER_THROUGH_NODE = "node --import tsx node_modules/@cucumber/cucumber/bin/cucumber.js features --import 'steps/**/*.ts'";

export function cucumberSuite(testCommand: string = CUCUMBER_THROUGH_ITS_BIN): ProjectFiles {
  return {
    'package.json': manifest({ test: testCommand }),
    'tsconfig.json': TYPESCRIPT_CONFIGURATION,
    'features/ordering/place-order.feature': PLACE_ORDER_FEATURE,
    'steps/ordering.steps.ts': ORDERING_STEPS,
    'steps/support/application.ts': APPLICATION_ADDRESS_SUPPORT,
  };
}

export function emptyProject(): ProjectFiles {
  return {
    'package.json': manifest({}),
    'tsconfig.json': TYPESCRIPT_CONFIGURATION,
    'features/.gitkeep': '',
  };
}

export const REGULAR_EXPRESSION_STEPS = `import { Given, Then, When } from '@cucumber/cucumber';

Given(/^I have (\\d+) items? in my cart$/, function (count: string) {
  return count;
});

When(/^I search for "([^"]*)"$/, function (text: string) {
  return text;
});

Then(/the total is (\\d+)/, function (total: string) {
  return total;
});
`;

export function suiteWithRegularExpressions(): ProjectFiles {
  return { ...emptyProject(), 'steps/cart.steps.ts': REGULAR_EXPRESSION_STEPS };
}
