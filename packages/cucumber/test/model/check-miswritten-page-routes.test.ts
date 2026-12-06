import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';
import { main } from '../../src/entry-points/cli/main';

let root: string;

const FEATURE = 'Feature: Orders\n\n  Scenario: Browse\n    Given the orders exist\n';

const PAGES = `import { UI } from '@semantic-cucumber/cucumber';

export const OrderPage = UI.page({
  route: 'orders/:orderId',
  access: 'authenticated',
  description: 'An order',
  elements: {},
});

export const OrdersPage = UI.page({
  description: 'The orders',
  access: 'authenticated',
  route: '/orders',
  elements: {},
});

export const LateOrdersPage = UI.page({
  route: '/orders?status=late',
  access: 'authenticated',
  description: 'The late orders',
  elements: {},
});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-page-routes-'));
  const files = { 'features/orders/browse.feature': FEATURE, 'semantics/pages/orders.page.ts': PAGES };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the pages whose route is not written from its first /, or declares a query', () => {
  it('names each one at the line of its route, with the route to write', () => {
    expect(check({ root }).miswrittenPageRoutes).toEqual([
      { file: 'semantics/pages/orders.page.ts', line: 4, page: 'OrderPage', route: 'orders/:orderId', corrected: '/orders/:orderId' },
      { file: 'semantics/pages/orders.page.ts', line: 18, page: 'LateOrdersPage', route: '/orders?status=late', corrected: '/orders', declaresAQuery: true },
    ]);
  });

  it('fails the check of the project, naming the page and the route to write', () => {
    const lines: string[] = [];
    const io = { out: (line: string) => lines.push(line), err: () => undefined };

    expect(main(['check', '--root', root], io)).toBe(1);
    expect(lines.join('\n')).toContain("semantics/pages/orders.page.ts:4   OrderPage: 'orders/:orderId', write '/orders/:orderId'");
    expect(lines.join('\n')).toContain("semantics/pages/orders.page.ts:18   LateOrdersPage: '/orders?status=late', write '/orders' and give the query when opening it");
  });
});
