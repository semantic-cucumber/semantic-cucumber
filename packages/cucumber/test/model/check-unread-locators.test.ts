import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Orders\n\n  Scenario: Browse\n    Given the orders exist\n';

const PAGES = `import { UI } from '@semantic-cucumber/cucumber';
import { rowOf } from './rows';

const ORDER_ROW = 'app-order-list-row app-table-row';
let noticeRow = 'app-notice-row';

export const OrdersPage = UI.page({
  route: '/orders',
  access: 'authenticated',
  description: 'The orders',
  elements: {
    orders: UI.components.list(UI.by.css(ORDER_ROW), { fields: { customer: '.name' }, actions: { actions: UI.by.css('button.order-actions') } }),
    notices: UI.components.list(UI.by.css(noticeRow), { fields: { title: '.title' } }),
    open: UI.by.css(rowOf('open')),
  },
});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-unread-locators-'));
  const files = { 'features/orders/browse.feature': FEATURE, 'semantics/pages/orders.page.ts': PAGES, 'semantics/pages/rows.ts': 'export const rowOf = (name: string) => `.${name}`;\n' };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the locators of a page the analysis cannot read', () => {
  it('names each one, and none of those a constant of the project gives', () => {
    expect(check({ root }).unreadLocators).toEqual([
      { file: 'semantics/pages/orders.page.ts', element: 'OrdersPage.notices', expression: 'UI.by.css(noticeRow)' },
      { file: 'semantics/pages/orders.page.ts', element: 'OrdersPage.open', expression: "UI.by.css(rowOf('open'))" },
    ]);
  });
});
