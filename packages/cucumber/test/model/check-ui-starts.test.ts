import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Shopping\n\n  Scenario: Browse\n    Given a product exists\n';

const PAGES = `import { UI } from '@semantic-cucumber/cucumber';

export const ProductPage = UI.page({ route: '/products/:sku', access: 'public', description: 'A product', elements: {} });
export const AccountPage = UI.page({ route: '/account', access: 'authenticated', description: 'The account', elements: {} });
export const BoardPage = UI.page({ route: '/board', access: 'restricted', description: 'The board', elements: {} });
`;

const USE_CASES = `import { UseCases } from '@semantic-cucumber/cucumber';

export const addToCart = UseCases.create({
  description: 'Add to the cart',
  ui: { access: 'authenticated', exec: (customer) => customer.open(ProductPage) },
});

export const lookAtAccount = UseCases.create({
  description: 'Look at the account',
  ui: { access: 'public', exec: (visitor: Actor) => visitor.open(AccountPage) },
});

export const signInFromAccount = UseCases.create({
  description: 'Sign in from the account',
  ui: { access: 'login', exec: (visitor: Actor) => visitor.open(AccountPage) },
});

export const lookAtBoard = UseCases.create({
  description: 'Look at the board',
  ui: { access: 'public', exec: (visitor: Actor) => visitor.open(BoardPage) },
});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ui-starts-'));
  const files = {
    'features/shopping/browse.feature': FEATURE,
    'semantics/pages/shop.pages.ts': PAGES,
    'semantics/domains/shopping/use-cases.ts': USE_CASES,
  };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a use case of the screen set against the page it starts on', () => {
  // A visitor cannot play what starts on a page only a signed-in user sees; a reserved action on a public page is common.
  it('names the use case more open than the page it opens, at its line, the page beside it', () => {
    expect(check({ root }).uiWiderThanPage).toEqual([
      { file: 'semantics/domains/shopping/use-cases.ts', line: 8, action: 'Look at the account', expression: 'AccountPage' },
      { file: 'semantics/domains/shopping/use-cases.ts', line: 13, action: 'Sign in from the account', expression: 'AccountPage' },
      { file: 'semantics/domains/shopping/use-cases.ts', line: 18, action: 'Look at the board', expression: 'BoardPage' },
    ]);
  });
});
