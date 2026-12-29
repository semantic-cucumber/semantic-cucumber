import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../../src/model/check';
import { discover } from '../../../src/analysis/sources/discovery';

let root: string;

function writeProject(files: Record<string, string>): void {
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

const FEATURE = `Feature: Order

  Scenario: Delete
    Given an order exists
    Then an order exists
`;

const STEPS = `import { Given, Then } from '@cucumber/cucumber';

Given('an order exists', () => {});
Then('it is gone', () => {});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-disc-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('discover', () => {
  // A default « features/ » on a project that keeps its scenarios elsewhere gives a false green.
  it('finds scenarios wherever they are', () => {
    writeProject({ 'test/integration/features/order.feature': FEATURE });

    expect(discover(root).featureFiles).toHaveLength(1);
  });

  it('keeps only the files that import Cucumber', () => {
    writeProject({
      'test/steps/order.steps.ts': STEPS,
      'src/app.ts': "export const Given = 1;\nGiven('piège', () => {});\n",
    });

    const { stepFiles } = discover(root);
    expect(stepFiles.map((f) => path.basename(f))).toEqual(['order.steps.ts']);
  });

  it('also recognises files already migrated to the facade', () => {
    writeProject({ 'test/steps/order.steps.ts': STEPS.replace('@cucumber/cucumber', '@semantic-cucumber/cucumber') });

    expect(discover(root).stepFiles).toHaveLength(1);
  });

  // An operation lives in a file importing `@semantic-cucumber/system`, not the Cucumber facade. Not keeping it apart
  // left the system declaration unread and emptied the outbound writes view.
  it('keeps system files apart, recognised by the system module', () => {
    writeProject({
      'test/steps/order.steps.ts': STEPS,
      'test/systems/accounts.ts': "import { Systems, Operation } from '@semantic-cucumber/system';\n",
    });

    const { stepFiles, systemFiles } = discover(root);

    expect(stepFiles.map((f) => path.basename(f))).toEqual(['order.steps.ts']);
    expect(systemFiles.map((f) => path.basename(f))).toEqual(['accounts.ts']);
  });

  // A front declares its channel through an adapter package: what is searched for a word of the library reads it too.
  it('lists every source file searched, whatever it imports', () => {
    writeProject({
      'test/steps/order.steps.ts': STEPS,
      'test/semantics/browser.ts': "import { front } from '@semantic-cucumber/system';\n",
    });

    expect(discover(root).sourceFiles.map((f) => path.basename(f)).sort()).toEqual(['browser.ts', 'order.steps.ts']);
  });

  it('does not walk into node_modules', () => {
    writeProject({
      'node_modules/paquet/steps.feature': FEATURE,
      'test/features/order.feature': FEATURE,
    });

    expect(discover(root).featureFiles).toHaveLength(1);
  });

  it('keeps a file that imports only the entry of the front', () => {
    writeProject({ 'semantics/customer.actor.ts': "import { Actors } from '@semantic-cucumber/cucumber/front';\nexport class Customer extends Actors.Human {}\n" });

    expect(discover(root).stepFiles).toEqual([path.join(root, 'semantics/customer.actor.ts')]);
  });
});

describe('check', () => {
  it('analyses without being given the folders', () => {
    writeProject({
      'test/integration/features/order.feature': FEATURE,
      'test/integration/steps/order.steps.ts': STEPS,
    });

    const result = check({ root });

    expect(result).toMatchObject({ featureFiles: 1, steps: 2, declarations: 2 });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({ declared: 'context', used: 'outcome' });
  });

  it('honours the folders it is given', () => {
    writeProject({
      'a/order.feature': FEATURE,
      'b/order.feature': FEATURE,
      'a/order.steps.ts': STEPS,
    });

    expect(check({ root, features: 'a' }).featureFiles).toBe(1);
  });

  // This case once gave a false green: zero files, zero findings, and a message that looked like success.
  it('returns zero files when the given folder is empty, asserting nothing', () => {
    writeProject({ 'test/features/order.feature': FEATURE });

    const result = check({ root, features: 'nulle-part' });

    expect(result).toMatchObject({ featureFiles: 0, steps: 0 });
    expect(result.findings).toEqual([]);
  });
});

describe('check — the use case a scenario of an event tests', () => {
  const sources = {
    'test/integration/semantics/messages/orders.ts': `import { Messages } from '@semantic-cucumber/cucumber';
export const orderCancelled = Messages.create<{ orderId: string }>({ topic: 'orders', name: 'OrderCancelled' });
`,
    'test/integration/semantics/domains/shipping/use-cases.ts': `import { UseCases } from '@semantic-cucumber/cucumber';
import { orderCancelled } from '../../messages/orders';
export const stopShipment = UseCases.create({ description: 'Stop the shipment of a cancelled order', message: orderCancelled });
`,
    'test/integration/steps/shipping.steps.ts': `import { When } from '@semantic-cucumber/cucumber';
import { orderCancelled } from '../semantics/messages/orders';
When.MessageReceived('orders cancels the order {word}', (incoming, { word }) => incoming.deliver(orderCancelled, { orderId: word }));
`,
  };

  it('attributes a tagged scenario to its use case', () => {
    writeProject({
      ...sources,
      'test/integration/features/shipping/cancelled.feature': `@use-case:stopShipment
Feature: Cancelled

  Scenario: Stop
    When orders cancels the order o-1
`,
    });

    const result = check({ root });

    expect(result.useCaseTagProblems).toEqual([]);
    expect(result.models[0]?.triggered).toEqual(['Stop the shipment of a cancelled order']);
  });

  it('refuses an untagged one, at its file and line, naming the use cases of its event', () => {
    writeProject({
      ...sources,
      'test/integration/features/shipping/cancelled.feature': `Feature: Cancelled

  Scenario: Stop
    When orders cancels the order o-1
`,
    });

    expect(check({ root }).useCaseTagProblems).toEqual([
      {
        file: 'test/integration/features/shipping/cancelled.feature',
        line: 3,
        scenario: 'Stop',
        cause: 'missing',
        written: [],
        candidates: ['stopShipment'],
      },
    ]);
  });
});

describe('check — the trigger a step plays', () => {
  const useCases = `import { UseCases } from '@semantic-cucumber/cucumber';
export const listOrders = UseCases.create({
  description: 'List the orders',
  http: {
    v1: { route: { method: 'GET', path: '/v1/orders' }, access: 'authenticated', exec: (http) => http.call() },
    v2: { route: { method: 'GET', path: '/v2/orders' }, access: 'authenticated', exec: (http) => http.call() },
  },
});
`;
  const feature = `Feature: Orders

  Scenario Outline: A customer lists the orders
    When Alice lists the orders on the <api> API

    Examples:
      | api        |
      | v2         |
      | V3         |
`;

  it('reads each row’s trigger from the Gherkin, and refuses a value the use case has no trigger for', () => {
    writeProject({
      'test/integration/semantics/domains/orders/use-cases.ts': useCases,
      'test/integration/steps/orders.steps.ts': `import { When } from '@semantic-cucumber/cucumber';
import { listOrders } from '../semantics/domains/orders/use-cases';
When.ActorPerforms('Alice lists the orders on the {api:word} API', ({ api }) => alice.performs(listOrders.by(api)));
`,
      'test/integration/features/orders/list-orders.feature': feature,
    });

    const result = check({ root });

    expect(result.models.map((model) => model.triggerChoices)).toEqual([[{ action: 'List the orders', trigger: 'v2' }], []]);
    expect(result.triggerProblems).toEqual([
      {
        file: 'test/integration/features/orders/list-orders.feature',
        line: 4,
        useCase: 'listOrders',
        cause: 'unknown',
        written: 'V3',
        triggers: ['v1', 'v2'],
      },
    ]);
  });

  it('refuses a step that plays it without .by, at its line', () => {
    writeProject({
      'test/integration/semantics/domains/orders/use-cases.ts': useCases,
      'test/integration/steps/orders.steps.ts': `import { When } from '@semantic-cucumber/cucumber';
import { listOrders } from '../semantics/domains/orders/use-cases';
When.ActorPerforms('Alice lists the orders on the {api:word} API', () => alice.performs(listOrders));
`,
      'test/integration/features/orders/list-orders.feature': feature,
    });

    expect(check({ root }).triggerProblems).toEqual([
      { file: 'test/integration/steps/orders.steps.ts', line: 3, useCase: 'listOrders', cause: 'missing', triggers: ['v1', 'v2'] },
    ]);
  });

  it('refuses a way of doing that plays a trigger the use case has not, at the line of its .via', () => {
    writeProject({
      'test/integration/semantics/domains/orders/use-cases.ts': useCases,
      'test/integration/steps/orders.steps.ts': `import { When } from '@semantic-cucumber/cucumber';
import { listOrders } from '../semantics/domains/orders/use-cases';
When.ActorPerforms('Alice lists the orders', 'the new API', () => alice.performs(listOrders.by('v2')))
  .via('the old API', () => alice.performs(listOrders.by('v0')));
`,
      'test/integration/features/orders/list-orders.feature': 'Feature: Orders\n\n  Scenario: A customer lists the orders\n    When Alice lists the orders\n',
    });

    expect(check({ root }).triggerProblems).toEqual([
      { file: 'test/integration/steps/orders.steps.ts', line: 4, useCase: 'listOrders', cause: 'unknown', written: 'v0', triggers: ['v1', 'v2'] },
    ]);
  });
});

describe('check — semantics/domains/ is cut as features/ is', () => {
  const useCase = (name: string) => `import { UseCases } from '@semantic-cucumber/cucumber';
export const ${name} = UseCases.create({ description: '${name}', http: { route: { method: 'GET', path: '/${name}' }, access: 'public', exec: (http) => http.call() } });
`;

  it('refuses a domain of semantics/ that features/ has not, with its folder', () => {
    writeProject({
      'test/integration/features/order/a.feature': FEATURE,
      'test/integration/steps/order.steps.ts': STEPS,
      'test/integration/semantics/domains/order/use-cases.ts': useCase('readOrder'),
      'test/integration/semantics/domains/housekeeping/use-cases.ts': useCase('purge'),
    });

    expect(check({ root }).orphanDomains).toEqual([
      { domain: 'housekeeping', directory: 'test/integration/semantics/domains/housekeeping' },
    ]);
  });

  it('does not take a file directly under semantics/domains/ for a domain', () => {
    writeProject({
      'test/integration/features/order/a.feature': FEATURE,
      'test/integration/steps/order.steps.ts': STEPS,
      'test/integration/semantics/domains/order/use-cases.ts': useCase('readOrder'),
      'test/integration/semantics/domains/shared-use-cases.ts': useCase('ping'),
    });

    expect(check({ root }).orphanDomains).toEqual([]);
  });

  it('takes a folder of features/ that semantics/ has not yet as a migration under way, not a fault', () => {
    writeProject({
      'test/integration/features/order/a.feature': FEATURE,
      'test/integration/features/stockAlerts/b.feature': FEATURE,
      'test/integration/steps/order.steps.ts': STEPS,
      'test/integration/semantics/domains/order/use-cases.ts': useCase('readOrder'),
    });

    expect(check({ root }).orphanDomains).toEqual([]);
  });
});

describe('check — a scenario the report could not tell from another', () => {
  it('refuses two files of one name in two folders of one name, their scenarios at the same line and of one name', () => {
    writeProject({
      'test/integration/features/merchandiser/orders/list.feature': FEATURE,
      'test/integration/features/customer/orders/list.feature': FEATURE,
      'test/integration/features/customer/list.feature': FEATURE,
      'test/integration/steps/order.steps.ts': STEPS,
    });

    expect(check({ root }).scenarioCollisions).toEqual([
      {
        key: expect.stringMatching(/^orders\/list\.feature:\d+\|/u),
        features: ['test/integration/features/customer/orders/list.feature', 'test/integration/features/merchandiser/orders/list.feature'],
      },
    ]);
  });
});
