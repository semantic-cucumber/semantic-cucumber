import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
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
    path: 'semantics/pages/layout.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const Layout = UI.layout({
        description: 'Every page',
        elements: { toasts: UI.components.toaster(UI.by.css('.toast')), banner: UI.components.element(UI.by.css('.banner')) },
      });
    `,
  },
  {
    path: 'semantics/pages/order.page.ts',
    text: `
      import { UI } from '@semantic-cucumber/cucumber';
      export const OrderPage = UI.page({
        route: '/orders/:orderId',
        access: 'authenticated',
        description: 'An order',
        elements: { lines: UI.components.list(UI.by.css('.line'), { fields: { name: 'span' }, actions: { remove: UI.components.button('Remove') } }), cancel: UI.components.button('Cancel') },
      });
    `,
  },
  {
    path: 'semantics/systems/orders.ts',
    text: `
      import { Systems } from '@semantic-cucumber/system';
      export const orders = Systems.ExternalApi.create({ name: 'orders', operations: {} });
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { front } from '@semantic-cucumber/system';
      import { Customer } from './actors';
      import { Layout } from './pages/layout.page';
      import { OrderPage } from './pages/order.page';
      initSemantics({ actors: { customer: Customer }, pages: [Layout, OrderPage], infra: front({ baseUrl }).withExternalApis(orders) });
    `,
  },
  {
    path: 'steps/order.steps.ts',
    text: `
      import { Then } from '@semantic-cucumber/cucumber';
      Then.Result('the order is answered', () => {});
      Then.UI.AccessDenied('the customer is refused the order').notifiedBy(OrderPage);
    `,
  },
];

const { root, project } = fixtureProject(FRONT, []);
const translate = createTranslator(CATALOGS.en, 'en');
const STEPS = path.join(root, 'steps/order.steps.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const thenOn = (stepText: string) =>
  definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: S\n    Then ${stepText}\n`, line: 3 } }, translate);
const options = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => [option.id, option.description])) : []);
const writtenInto = (edit: unknown) => (edit as { changes: Record<string, { newText: string }[]> }).changes[uriOf(STEPS)]?.[0]?.newText ?? '';

describe('checking what the screen of a front showed', () => {
  const SHOWN: WizardAnswers = [['operation', 'technical'], ['check', 'appears'], ['occurrence', 'present']];

  // Any element of a page appears: a toaster's journal keeps a toast gone since, another element is read as it stands.
  it('asks the page, every one holding an element, then the element', () => {
    const then = thenOn('the customer sees a toast');
    const page = then.walk(SHOWN).current;
    const element = then.walk([...SHOWN, ['page', 'Layout']]).current;

    expect(page).toMatchObject({ id: 'page', question: 'On which page?' });
    expect(page?.kind === 'choice' && page.sections[0]?.options.map((option) => [option.id, option.description])).toEqual([['Layout', 'Every page'], ['OrderPage', '/orders/:orderId']]);
    expect(element).toMatchObject({ id: 'element', question: 'Which element of Layout?' });
    expect(options(element)).toEqual([['toasts', 'TOASTER'], ['banner', 'ELEMENT']]);
  });

  it('checks it, the page imported from its file', () => {
    const walk = thenOn('the customer sees a toast').walk([...SHOWN, ['page', 'Layout'], ['element', 'toasts'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(walk.preview?.code).toContain(").appears(\n  Layout.toasts,\n  within('5s'),\n  (shown, { customer }) => {");
    expect(writtenInto(walk.result?.edit)).toContain("import { Layout } from '../semantics/pages/layout.page';");
  });
});

describe('checking from a front what leaves the browser', () => {
  it('waits for a call the page makes after the gesture, as for what it shows', () => {
    const walk = thenOn('the order is asked for').walk([['operation', 'technical'], ['check', 'requested'], ['occurrence', 'present'], ['system', 'orders'], ['part', 'whole']]);

    expect(walk.preview?.code).toContain("orders,\n  within('5s'),");
  });
});

describe('checking what the screen of a front holds after the use case', () => {
  const HOLDS: WizardAnswers = [['operation', 'technical'], ['check', 'holdsIn'], ['occurrence', 'present']];

  it('asks the page, or the browser, then the element read as it is now, a toaster aside', () => {
    const then = thenOn('the order still shows its lines');

    expect(options(then.walk(HOLDS).current)).toEqual([
      ['Browser', 'The browser itself'],
      ['Layout', 'Every page'],
      ['OrderPage', '/orders/:orderId'],
    ]);
    expect(options(then.walk([...HOLDS, ['page', 'Layout']]).current)).toEqual([['banner', 'ELEMENT']]);
    expect(options(then.walk([...HOLDS, ['page', 'Browser']]).current).map(([id]) => id)).toEqual(['route', 'localStorage', 'sessionStorage', 'cookies']);
  });

  it('reads it, the page imported from its file, the browser from the library', () => {
    const lines = thenOn('the order still shows its lines').walk([...HOLDS, ['page', 'OrderPage'], ['element', 'lines'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);
    const route = thenOn('the order still shows its lines').walk([...HOLDS, ['page', 'Browser'], ['element', 'route'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(lines.preview?.code).toContain(").shown(\n  OrderPage.lines,\n  within('5s'),\n  (lines) => {");
    expect(writtenInto(lines.result?.edit)).toContain("import { OrderPage } from '../semantics/pages/order.page';");
    expect(writtenInto(route.result?.edit)).toContain("import { Browser, Then, within } from '@semantic-cucumber/cucumber';");
  });
});

describe('checking that the screen of a front refused the actor', () => {
  const REFUSED: WizardAnswers = [['operation', 'technical'], ['check', 'AccessDenied']];

  it('counts the refusals the project writes apart from the answers', () => {
    const operation = thenOn('the customer is done').walk([['operation', 'technical']]).current;

    expect(operation?.kind === 'choice' && operation.sections[0]?.options.map((option) => option.description)).toEqual(['Then.Result(…).of · 1 in the project', 'Then.UI.AccessDenied · 1 in the project']);
  });

  it('asks how the screen refused it', () => {
    const refusal = thenOn('the customer is refused the cancellation').walk(REFUSED).current;

    expect(refusal).toMatchObject({ id: 'refusal', question: 'How does the screen refuse it?' });
    expect(refusal?.kind === 'choice' && refusal.sections.flatMap((section) => section.options.map((option) => [option.id, option.label]))).toEqual([
      ['hides', 'It hides an element'],
      ['disables', 'It disables an element'],
      ['notifiedBy', 'It shows a notice, or lands on a page'],
    ]);
  });

  it('offers only what a gesture reaches when an element is hidden or disabled: an element only read refuses nobody', () => {
    expect(options(thenOn('the customer is refused the cancellation').walk([...REFUSED, ['refusal', 'disables'], ['page', 'OrderPage']]).current)).toEqual([['cancel', 'button']]);
    expect(options(thenOn('the customer is refused the cancellation').walk([...REFUSED, ['refusal', 'hides'], ['page', 'OrderPage']]).current)).toEqual([['cancel', 'button']]);
  });

  // The action of a row is reached through the row, named by its fields: `OrderPage.lines.row({ name }).remove`.
  it('leaves the action of a row of a list out: which row is the author\'s to say', () => {
    expect(options(thenOn('the customer is refused the removal').walk([...REFUSED, ['refusal', 'hides'], ['page', 'OrderPage']]).current).map(([key]) => key)).toEqual(['cancel']);
  });

  it('offers the page itself to a notice, a page the refusal lands on', () => {
    const element = thenOn('the customer is refused the order').walk([...REFUSED, ['refusal', 'notifiedBy'], ['page', 'OrderPage']]).current;

    expect(options(element)).toEqual([
      [':page', 'The page itself'],
      ['lines', 'LIST'],
    ]);
  });

  it('writes the refusal, nothing left to write, the page imported', () => {
    const walk = thenOn('the customer is refused the cancellation').walk([...REFUSED, ['refusal', 'disables'], ['page', 'OrderPage'], ['element', 'cancel'], ['file', 'steps/order.steps.ts']]);
    const page = thenOn('the customer is refused the order').walk([...REFUSED, ['refusal', 'notifiedBy'], ['page', 'OrderPage'], ['element', ':page']]);

    expect(walk.preview?.code).toBe("Then.UI.AccessDenied('the {actor} is refused the cancellation').disables(OrderPage.cancel);");
    expect(page.preview?.code).toBe("Then.UI.AccessDenied('the {actor} is refused the order').notifiedBy(OrderPage);");
    expect(writtenInto(walk.result?.edit)).toContain("import { OrderPage } from '../semantics/pages/order.page';");
  });
});
