import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Order\n\n  Scenario: Pay\n    Given an order exists\n';

const USE_CASES = `import { UseCases } from '@semantic-cucumber/cucumber';

export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: { route: { method: 'POST', path: '/orders' }, exec: (http) => http.call() },
});

export const archiveOrders = UseCases.create({
  description: 'Archive the orders',
});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-action-problems-'));
  const files = { 'features/ordering/order.feature': FEATURE, 'semantics/domains/ordering/use-cases.ts': USE_CASES };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the problems check finds in the use cases a project declares', () => {
  it('names the HTTP use case declared without its access, by its description, in its file from the project root, at its line', () => {
    expect(check({ root }).accessProblems).toEqual([
      { line: 3, cause: 'missing', file: 'semantics/domains/ordering/use-cases.ts', action: 'Place an order' },
    ]);
  });

  it('names the use case nothing triggers, by its description, in its file from the project root, at its line', () => {
    expect(check({ root }).shapeProblems).toEqual([
      { line: 8, cause: 'noEntry', file: 'semantics/domains/ordering/use-cases.ts', action: 'Archive the orders' },
    ]);
  });
});
