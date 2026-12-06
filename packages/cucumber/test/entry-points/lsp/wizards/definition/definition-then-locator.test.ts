import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { fixtureProject, type FixtureFile } from '../../fixture-project';

const FRONT: FixtureFile[] = [
  {
    path: 'semantics/actors.ts',
    text: `
      import { Actors } from '@semantic-cucumber/cucumber';
      export class Customer extends Actors.Human {}
    `,
  },
  {
    path: 'semantics/pages/cart.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const CartPage = UI.page({
        route: '/cart',
        scope: UI.by.css('main'),
        access: 'authenticated',
        description: 'The cart',
        elements: { checkOut: UI.components.button('Check out'), couponCode: UI.by.label('Coupon code'), page: UI.by.label('Page number'), newElement: UI.by.label('New element') },
      });
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { front } from '@semantic-cucumber/playwright';
      import { Customer } from './actors';
      import { CartPage } from './pages/cart.page';
      initSemantics({ actors: { customer: Customer }, pages: [CartPage], infra: front({ baseUrl }) });
    `,
  },
  {
    path: 'steps/cart.steps.ts',
    text: `
      import { Then } from '@semantic-cucumber/cucumber';
      Then.UI.AccessDenied('the customer is refused the cart').notifiedBy(CartPage);
    `,
  },
];

const { root, project } = fixtureProject(FRONT, []);
const translate = createTranslator(CATALOGS.en, 'en');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const thenOn = (stepText: string) =>
  definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: S\n    Then ${stepText}\n`, line: 3 } }, translate);

describe('a refusal on a locator of a page', () => {
  const HIDDEN: WizardAnswers = [['operation', 'technical'], ['check', 'AccessDenied'], ['refusal', 'hides'], ['page', 'CartPage']];

  it('reaches the locator on the page itself, as an element is', () => {
    const element = thenOn('the customer is refused the coupon').walk(HIDDEN).current;
    const offered = element?.kind === 'choice' ? element.sections.flatMap((section) => section.options.map((option) => option.id)) : [];
    const walk = thenOn('the customer is refused the coupon').walk([...HIDDEN, ['element', 'couponCode']]);

    expect(offered).toEqual(['checkOut', 'couponCode', 'page', 'newElement']);
    expect(walk.preview?.code).toBe("Then.UI.AccessDenied('the {actor} is refused the coupon').hides(CartPage.couponCode);");
  });

  it('writes a locator named as a choice of the wizard is, the whole page or a new element', () => {
    const page = thenOn('the customer is refused the pages').walk([...HIDDEN, ['element', 'page']]);
    const added = thenOn('the customer is refused the addition').walk([...HIDDEN, ['element', 'newElement']]);

    expect(page.preview?.code).toBe("Then.UI.AccessDenied('the {actor} is refused the pages').hides(CartPage.page);");
    expect(added.preview?.code).toBe("Then.UI.AccessDenied('the {actor} is refused the addition').hides(CartPage.newElement);");
  });
});
