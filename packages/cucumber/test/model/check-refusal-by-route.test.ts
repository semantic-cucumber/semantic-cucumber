import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Cart\n\n  Scenario: Open the cart\n    Then the visitor must sign in first\n';

const PAGES = `import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const CartPage = UI.page({ route: '/cart', access: 'authenticated', description: 'The cart', elements: {} });
export const UnauthorizedPage = UI.page({ route: '/unauthorized', role: PageRole.UNAUTHENTICATED, description: 'Sign-in required', elements: {} });
export const ForbiddenPage = UI.page({ route: '/forbidden', role: PageRole.FORBIDDEN, description: 'Access denied', elements: {} });
export const NotFoundPage = UI.page({ route: '/not-found', role: PageRole.NOT_FOUND, description: 'Not found', elements: {} });
`;

const STEPS = `import { Then, within } from '@semantic-cucumber/cucumber';

Then.UI.RouteIs('the visitor must sign in first', UnauthorizedPage, within('5s'));
Then.UI.RouteIs('the customer is refused catalog management', ForbiddenPage);
Then.UI.RouteIs('the page is not found', NotFoundPage, within('5s'));
Then.UI.RouteIs('the visitor lands on the cart', CartPage);
Then.UI.RouteIs('the visitor lands on {string}', within('5s'));
Then.UI.AccessDenied('the visitor is sent to sign in').notifiedBy(UnauthorizedPage);
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-refusal-by-route-'));
  const files = {
    'features/cart/cart.feature': FEATURE,
    'semantics/pages/shop.pages.ts': PAGES,
    'steps/access.steps.ts': STEPS,
  };
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a refusal checked by the route of its page alone', () => {
  // A RouteIs neither stops the When at the refusal nor tells the report a refusal: AccessDenied does both. A 404 is no refusal of access.
  it('names each RouteIs given a page of a 401 or a 403, at its line, the page beside it', () => {
    expect(check({ root }).refusalsByRoute).toEqual([
      { file: 'steps/access.steps.ts', line: 3, action: 'the visitor must sign in first', expression: 'UnauthorizedPage' },
      { file: 'steps/access.steps.ts', line: 4, action: 'the customer is refused catalog management', expression: 'ForbiddenPage' },
    ]);
  });
});
