import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import { walkRecap, type WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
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
        elements: { toasts: UI.components.toaster(UI.by.css('.toast')) },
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
        elements: { lines: UI.components.list(UI.by.css('.line'), { fields: { name: 'span' } }), cancel: UI.components.button('Cancel') },
      });
    `,
  },
  {
    path: 'semantics/init.ts',
    text: `
      import { initSemantics } from '@semantic-cucumber/cucumber';
      import { front } from '@semantic-cucumber/playwright';
      import { Customer } from './actors';
      import { Layout } from './pages/layout.page';
      import { OrderPage } from './pages/order.page';
      initSemantics({ actors: { customer: Customer }, pages: [Layout, OrderPage], infra: front({ baseUrl }) });
    `,
  },
  {
    path: 'steps/order.steps.ts',
    text: `
      import { Then } from '@semantic-cucumber/cucumber';
      Then.Result('the order is answered', () => {});
    `,
  },
];

const { root, project } = fixtureProject(FRONT, []);
const translate = createTranslator(CATALOGS.en, 'en');
const ORDER_PAGE = path.join(root, 'semantics/pages/order.page.ts');
const INVOICE_PAGE = path.join(root, 'semantics/pages/invoice.page.ts');
const INIT = path.join(root, 'semantics/init.ts');
const STEPS = path.join(root, 'steps/order.steps.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const thenOn = (stepText: string) =>
  definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: S\n    Then ${stepText}\n`, line: 3 } }, translate);
const sections = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => [section.label, section.options.map((option) => option.id)]) : []);
const pinned = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.pinned.map((option) => [option.id, option.label]) : []);
const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const writtenTo = (edit: unknown, file: string): string => {
  const { changes = {}, documentChanges = [] } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
  return [...(changes[uriOf(file)] ?? []), ...documentChanges.filter((change) => change.textDocument?.uri === uriOf(file)).flatMap((change) => change.edits ?? [])].map((edit) => edit.newText).join('');
};

const SHOWN: WizardAnswers = [['operation', 'appears'], ['occurrence', 'present'], ['message', 'elsewhere']];
const HOLDS: WizardAnswers = [['operation', 'pageShows'], ['occurrence', 'present']];
const DISABLES: WizardAnswers = [['operation', 'refused'], ['refusal', 'disables']];

describe('reading on the screen of a front an element the project does not declare yet', () => {
  // An element may be missing from a page as much as a page may be missing: every page is offered, and a new one.
  it('offers every page, those holding an element the check reads first, and a new page', () => {
    const page = thenOn('the customer sees a notice').walk(SHOWN).current;

    expect(sections(page)).toEqual([[undefined, ['Layout', 'OrderPage']]]);
    expect(pinned(page)).toEqual([['new', 'New page…']]);
  });

  it('offers a new element beside the declared ones, a toaster or any other', () => {
    const onLayout = thenOn('the customer sees a notice').walk([...SHOWN, ['page', 'Layout']]).current;
    const onOrder = thenOn('the customer sees a notice').walk([...SHOWN, ['page', 'OrderPage']]).current;

    expect(pinned(onLayout)).toEqual([[':newElement', 'New element…']]);
    expect(optionIds(onOrder)).toEqual(['lines']);
    expect(pinned(onOrder)).toEqual([[':newElement', 'New element…']]);
  });

  it('asks what the element is among what the check reads, then how to find it, the value typed under the way chosen', () => {
    const kind = thenOn('the order shows its total').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'total']]).current;
    const finder = thenOn('the order shows its total').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'total'], ['elementKind', 'element']]).current;

    expect(kind).toMatchObject({ kind: 'choice', id: 'elementKind', question: 'What is total?' });
    expect(optionIds(kind)).toEqual(['element', 'list', 'table', 'alert', 'section', 'dialog', 'textbox', 'checkbox', 'radioGroup']);
    expect(finder).toMatchObject({ kind: 'choice', id: 'elementFinder', question: 'How is total found?' });
    expect(optionIds(finder)).toEqual(['testId', 'css', 'text']);
    expect(finder?.kind === 'choice' && finder.sections[0]?.options.map((option) => [option.id, option.input])).toEqual([
      ['testId', { value: 'total', placeholder: 'Its data-testid' }],
      ['css', { value: '', placeholder: 'Its CSS selector, as #total, .order .total or [name="total"]', chips: [{ label: '#total', title: 'An id' }, { label: '.total', title: 'A class' }, { label: '[name="total"]', title: 'An attribute' }] }],
      ['text', { value: '', placeholder: 'The text it shows' }],
    ]);
  });

  it('refuses a way to find the element without its value', () => {
    const asked = thenOn('the order shows its total');
    asked.walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'total'], ['elementKind', 'element']]);

    expect(asked.check('elementFinder', 'testId: ')).toEqual({ ok: false, message: 'Required' });
    expect(asked.check('elementFinder', 'css:.total')).toEqual({ ok: true });
  });

  it('asks what the new element is among what appears, a toaster found by its test id or a CSS selector', () => {
    const kind = thenOn('the customer sees a notice').walk([...SHOWN, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'notices']]).current;
    const finder = thenOn('the customer sees a notice').walk([...SHOWN, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'notices'], ['elementKind', 'toaster']]).current;

    expect(optionIds(kind)).toEqual(['toaster', 'alert', 'dialog', 'element', 'list', 'table', 'section']);
    expect(finder).toMatchObject({ id: 'elementFinder' });
    expect(optionIds(finder)).toEqual(['testId', 'css']);
  });

  it('adds the toaster to the elements of its page, and reads it', () => {
    const walk = thenOn('the customer sees a notice').walk([...SHOWN, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'notices'], ['elementKind', 'toaster'], ['elementFinder', 'testId:notices'], ['content', 'says'], ['appear', 'immediately'], ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(walk.preview?.code).toContain(').appears(\n  OrderPage.notices,');
    expect(writtenTo(walk.result?.edit, ORDER_PAGE)).toContain("elements: { lines: UI.components.list(UI.by.css('.line'), { fields: { name: 'span' } }), cancel: UI.components.button('Cancel'), notices: UI.components.toaster(UI.by.testId('notices')) },");
    expect(walk.files?.map((file) => [file.path, file.created, file.why])).toEqual([
      ['steps/order.steps.ts', false, 'The definition of "Then the {customer} sees a notice", imports included.'],
      ['semantics/pages/order.page.ts', false, 'Adds notices to the page OrderPage.'],
    ]);
  });

  it('adds a button a refusal disables to the elements of its page, found by the name it shows', () => {
    const kinds = thenOn('the customer cannot archive the order').walk([...DISABLES, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'archive']]).current;
    const name = thenOn('the customer cannot archive the order').walk([...DISABLES, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'archive'], ['elementKind', 'button']]).current;
    const walk = thenOn('the customer cannot archive the order').walk([...DISABLES, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'archive'], ['elementKind', 'button'], ['elementName', 'Archive'], ['file', 'steps/order.steps.ts']]);

    expect(optionIds(kinds)).toEqual(['button', 'link']);
    expect(name).toMatchObject({ kind: 'text', id: 'elementName', question: 'The name archive shows' });
    expect(walk.preview?.code).toBe("Then.UI.AccessDenied('the {actor} cannot archive the order').disables(OrderPage.archive);");
    expect(writtenTo(walk.result?.edit, ORDER_PAGE)).toContain("elements: { lines: UI.components.list(UI.by.css('.line'), { fields: { name: 'span' } }), cancel: UI.components.button('Cancel'), archive: UI.components.button('Archive') },");
  });

  it('adds a textbox the screen shows to the elements of its page, found by its label', () => {
    const named = thenOn('the order shows its note').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'note'], ['elementKind', 'textbox']]);
    const walk = thenOn('the order shows its note').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'note'], ['elementKind', 'textbox'], ['elementName', 'Note'], ['file', 'steps/order.steps.ts']]);

    expect(named.current).toMatchObject({ kind: 'text', id: 'elementName', question: 'The name note shows' });
    expect(named.preview?.code).toContain('note: UI.components.textbox(…)');
    expect(walk.preview?.code).toContain('.shown(\n  OrderPage.note,');
    expect(writtenTo(walk.result?.edit, ORDER_PAGE)).toContain("cancel: UI.components.button('Cancel'), note: UI.components.textbox('Note') },");
  });

  it('adds a checkbox the screen shows to the elements of its page, found by its label', () => {
    const walk = thenOn('the order is gift-wrapped').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'giftWrap'], ['elementKind', 'checkbox'], ['elementName', 'Gift wrapping'], ['file', 'steps/order.steps.ts']]);

    expect(writtenTo(walk.result?.edit, ORDER_PAGE)).toContain("cancel: UI.components.button('Cancel'), giftWrap: UI.components.checkbox('Gift wrapping') },");
  });

  it('adds a radio group the screen shows to the elements of its page, found by its name', () => {
    const walk = thenOn('express delivery is chosen').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'delivery'], ['elementKind', 'radioGroup'], ['elementName', 'Delivery'], ['file', 'steps/order.steps.ts']]);

    expect(writtenTo(walk.result?.edit, ORDER_PAGE)).toContain("cancel: UI.components.button('Cancel'), delivery: UI.components.radioGroup('Delivery') },");
  });

  it('shows the page the element goes into, the element written as it is answered', () => {
    const keyed = thenOn('the order shows its total').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'total']]);

    expect(keyed.current).toMatchObject({ id: 'elementKind' });
    expect(keyed.preview?.file).toBe('semantics/pages/order.page.ts');
    expect(keyed.preview?.code).toContain('total: UI.components.…');
  });

  it('shows the element found the way being typed, before it is answered', () => {
    const typing = thenOn('the order shows its total').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ['elementKey', 'total'], ['elementKind', 'element']], ['elementFinder', 'testId:order-to']);

    expect(typing.current).toMatchObject({ id: 'elementFinder' });
    expect(typing.preview?.code).toContain("total: UI.components.element(UI.by.testId('order-to'))");
  });

  it('counts the same total on each question of the element declared', () => {
    const declaring = (answers: WizardAnswers) => thenOn('the order shows its total').walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement'], ...answers]).current?.group;

    expect([declaring([]), declaring([['elementKey', 'total']]), declaring([['elementKey', 'total'], ['elementKind', 'element']])].map((group) => [group?.position, group?.count])).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('refuses a key the page already has, and one the code cannot use', () => {
    const asked = thenOn('the order shows its total');
    asked.walk([...HOLDS, ['page', 'OrderPage'], ['element', ':newElement']]);

    expect(asked.check('elementKey', 'cancel')).toEqual({ ok: false, message: 'OrderPage already has cancel' });
    expect(asked.check('elementKey', 'the total')).toEqual({ ok: false, message: 'A key the code can use: banner' });
    expect(asked.check('elementKey', 'total')).toEqual({ ok: true });
  });
});

describe('reading on the screen of a front a page the project does not declare yet', () => {
  const NEW_INVOICE: WizardAnswers = [
    ...HOLDS,
    ['page', 'new'],
    ['pageName', 'invoice'],
    ['pageRoute', '/invoices/:invoiceId'],
    ['pageScope', 'app-invoice-page'],
    ['pageAccess', 'authenticated'],
    ['elementKey', 'total'],
    ['elementKind', 'element'],
    ['elementFinder', 'testId:invoice-total'],
  ];

  it('declares the page as generate page does, then its element, each told one level in', () => {
    const declared = thenOn('the invoice shows its total').walk(NEW_INVOICE);

    expect(walkRecap(declared.trail, declared.current).lines.map((line) => [line.text, line.depth ?? 0])).toEqual([
      ['The page shows a value, a list, a state…', 0],
      ['…on a new page', 0],
      ['Named InvoicePage, in pages/invoice.page.ts', 1],
      ['At /invoices/:invoiceId', 1],
      ['Shown in app-invoice-page', 1],
      ['Seen by a signed-in user only', 1],
      ['Named total', 1],
      ['An element without an ARIA pattern', 1],
      ["Found by UI.by.testId('invoice-total')", 1],
    ]);
  });

  it('shows the page as it takes shape, each line coming with its answer', () => {
    const named = thenOn('the invoice shows its total').walk([...HOLDS, ['page', 'new'], ['pageName', 'invoice']]);
    const keyed = thenOn('the invoice shows its total').walk(NEW_INVOICE.slice(0, 9));

    expect(named.current).toMatchObject({ id: 'pageRoute' });
    expect(named.preview).toMatchObject({ title: 'Page preview', file: 'semantics/pages/invoice.page.ts' });
    // Not answered yet, the scope has no line, and nothing more is imported for it.
    expect(named.preview?.code).toContain("import { UI } from '@semantic-cucumber/cucumber';");
    expect(named.preview?.code).toContain("export const InvoicePage = UI.page({\n  description: 'Invoice',\n  elements: {},\n});");
    expect(keyed.current).toMatchObject({ id: 'elementFinder' });
    expect(keyed.preview?.code).toContain("route: '/invoices/:invoiceId',\n  scope: UI.by.css('app-invoice-page'),\n  access: 'authenticated',");
    expect(keyed.preview?.code).toContain('elements: { total: UI.components.element(…) },');
  });

  it('writes the page with its element, lists it in init.ts, and imports it in the steps', () => {
    const walk = thenOn('the invoice shows its total').walk([...NEW_INVOICE, ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(writtenTo(walk.result?.edit, INVOICE_PAGE)).toBe(
      [
        "import { UI } from '@semantic-cucumber/cucumber';",
        '',
        'export const InvoicePage = UI.page({',
        "  route: '/invoices/:invoiceId',",
        "  scope: UI.by.css('app-invoice-page'),",
        "  access: 'authenticated',",
        "  description: 'Invoice',",
        "  elements: { total: UI.components.element(UI.by.testId('invoice-total')) },",
        '});',
        '',
      ].join('\n'),
    );
    expect(writtenTo(walk.result?.edit, INIT)).toContain('pages: [Layout, OrderPage, InvoicePage]');
    expect(writtenTo(walk.result?.edit, STEPS)).toContain("import { InvoicePage } from '../semantics/pages/invoice.page';");
    expect(walk.preview).toMatchObject({ title: 'Definition preview' });
    expect(walk.preview?.code).toContain(').shown(\n  InvoicePage.total,');
  });
});

describe('the files finishing writes, said before they are written', () => {
  const NEW_INVOICE: WizardAnswers = [...HOLDS, ['page', 'new'], ['pageName', 'invoice'], ['pageRoute', '/invoices/:invoiceId'], ['pageScope', 'app-invoice-page'], ['pageAccess', 'authenticated'], ['elementKey', 'total'], ['elementKind', 'element'], ['elementFinder', 'testId:invoice-total']];

  it('lists the definition first, then what is declared on the way, each with what it brings', () => {
    const walk = thenOn('the invoice shows its total').walk([...NEW_INVOICE, ['more1', 'done'], ['file', 'steps/order.steps.ts']]);

    expect(walk.files?.map((file) => [file.path, file.created, file.why])).toEqual([
      ['steps/order.steps.ts', false, 'The definition of "Then the invoice shows its total", imports included.'],
      ['semantics/pages/invoice.page.ts', true, 'Declares the page InvoicePage, with total.'],
      ['semantics/init.ts', false, 'Lists InvoicePage among the pages, so that scenarios can open it.'],
    ]);
    expect(walk.summary).toEqual([]);
  });

  it('gives each file its text now and its text once written, none before for a file it creates', () => {
    const walk = thenOn('the invoice shows its total').walk([...NEW_INVOICE, ['more1', 'done'], ['file', 'steps/order.steps.ts']]);
    const [steps, page, init] = walk.files ?? [];

    expect(steps).toMatchObject({ uri: uriOf(STEPS), before: fs.readFileSync(STEPS, 'utf8'), after: writtenTo(walk.result?.edit, STEPS) });
    expect(page).toMatchObject({ uri: uriOf(INVOICE_PAGE), after: writtenTo(walk.result?.edit, INVOICE_PAGE) });
    expect(page).not.toHaveProperty('before');
    expect(init?.after).toContain('pages: [Layout, OrderPage, InvoicePage]');
  });

  it('lists no file while a question is left', () => {
    expect(thenOn('the invoice shows its total').walk(NEW_INVOICE).files).toBeUndefined();
  });
});
