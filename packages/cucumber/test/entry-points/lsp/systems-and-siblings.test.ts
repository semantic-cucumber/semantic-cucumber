import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CompletionItem, Hover, Location } from 'vscode-languageserver-protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from './lsp-session';

const SHIPPING = path.resolve(CUSTOMERS, '../shipping');

const SIGN_UP = 'test/integration/features/accounts/sign-up.feature';
const ACCOUNT_STEPS = 'test/integration/steps/accounts.steps.ts';
const CUSTOMERS_DB = 'test/integration/semantics/domains/accounts/views/customers.db.ts';
const CUSTOMER_EVENTS = 'test/integration/semantics/domains/accounts/views/customer-events.ts';
const PREPARE_SHIPMENT = 'test/integration/features/shipping/prepare-shipment.feature';
const SHIPPING_CUSTOMERS = 'test/integration/semantics/systems/customers.ts';

/** The 0-based line where `text` is written in a file of a project. */
function lineOf(root: string, relative: string, text: string): number {
  const line = fs.readFileSync(path.join(root, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));
  if (line < 0) throw new Error(`${text} is not in ${relative}`);
  return line;
}

/** How many lines of the project's features write this step, an outline's line counted once. */
function usesIn(root: string, step: string): number {
  const features = fs.readdirSync(path.join(root, 'test/integration/features'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.feature'));
  return features
    .flatMap((file) => fs.readFileSync(path.join(root, 'test/integration/features', file), 'utf8').split('\n'))
    .filter((written) => new RegExp(`^\\s*(Given|When|Then|And|But)\\s+${step}\\s*$`).test(written)).length;
}

const link = (root: string, relative: string, line: number, text = relative) => `[${text}](${uriOf(path.join(root, relative))}#L${line + 1})`;

let customers: LspSession;
let shipping: LspSession;

beforeAll(async () => {
  [customers, shipping] = await Promise.all([openSession(CUSTOMERS), openSession(SHIPPING)]);
});

afterAll(async () => {
  await Promise.all([customers.shutdown(), shipping.shutdown()]);
});

async function hoverOver(session: LspSession, root: string, feature: string, step: string): Promise<string> {
  const line = lineOf(root, feature, step);
  const written = fs.readFileSync(path.join(root, feature), 'utf8').split('\n')[line] ?? '';
  const hover = await session.request<Hover | null>('textDocument/hover', {
    textDocument: { uri: uriOf(path.join(root, feature)) },
    position: { line, character: written.indexOf(step) + step.length - 1 },
  });
  return hover === null ? '' : (hover.contents as { value: string }).value;
}

describe('hovering a step names each system it touches', () => {
  it('a database, its kind, its declaration, its canonical name and the part the step checks', async () => {
    const markdown = await hoverOver(customers, CUSTOMERS, SIGN_UP, 'an account is created for "carol@demo-shop.test" named "Carol"');

    expect(markdown).toContain(`🗄️ SQL database · ${link(CUSTOMERS, CUSTOMERS_DB, lineOf(CUSTOMERS, CUSTOMERS_DB, 'export const customersDb'), 'customersDb')} · \`db:customers\` — table customers · created`);
  });

  it('a message bus a step checks a message on', async () => {
    const markdown = await hoverOver(customers, CUSTOMERS, SIGN_UP, 'customers announces that "carol@demo-shop.test" registered');

    expect(markdown).toContain(`📨 Message bus · ${link(CUSTOMERS, CUSTOMER_EVENTS, lineOf(CUSTOMERS, CUSTOMER_EVENTS, 'export const customerEvents'), 'customerEvents')} · \`bus:customers\` — topic customers`);
  });

  it('the system a Given sets up as a whole', async () => {
    const markdown = await hoverOver(customers, CUSTOMERS, SIGN_UP, 'Alice has an account with the password "correct horse"');

    expect(markdown).toContain('**State set up**');
    expect(markdown).toContain(`🗄️ SQL database · ${link(CUSTOMERS, CUSTOMERS_DB, lineOf(CUSTOMERS, CUSTOMERS_DB, 'export const customersDb'), 'customersDb')} · \`db:customers\``);
    expect(markdown).not.toContain('`db:customers` —');
  });

  it('an external API a Given stubs, which makes it a stubbed dependency rather than a state', async () => {
    const markdown = await hoverOver(shipping, SHIPPING, PREPARE_SHIPMENT, 'customers delivers "alice@demo-shop.test" in "Paris"');

    expect(markdown).toContain('**Stubbed dependency**');
    expect(markdown).toContain(
      `🌐 External API · ${link(SHIPPING, SHIPPING_CUSTOMERS, lineOf(SHIPPING, SHIPPING_CUSTOMERS, 'export const customers'), 'customers')} · \`customers:delivery addresses\` — readDeliveryAddress`,
    );
  });
});

describe('hovering a step lists its sibling steps', () => {
  it('the other steps on the same part of the system, the same keyword first, each with its uses', async () => {
    const markdown = await hoverOver(customers, CUSTOMERS, SIGN_UP, 'an account is created for "carol@demo-shop.test" named "Carol"');
    const sibling = (phrase: string) =>
      `◆ ${link(CUSTOMERS, ACCOUNT_STEPS, lineOf(CUSTOMERS, ACCOUNT_STEPS, `'${phrase}'`), phrase)} · ${usesIn(CUSTOMERS, phrase.replace(/\{\w+(:\w+)?\}/g, '.+'))}`;

    expect(markdown).toContain('**Sibling steps** — same `customersDb.tables.customers`');
    expect(markdown).toContain(sibling('no account is created'));
    expect(markdown).toContain(sibling('no account is changed'));
    expect(markdown).toContain(sibling('the account of {customer} is anonymized'));
  });

  it('counts the steps on the other parts of the same system without listing them', async () => {
    const markdown = await hoverOver(customers, CUSTOMERS, SIGN_UP, 'an account is created for "carol@demo-shop.test" named "Carol"');

    expect(markdown).toMatch(/\d+ more on `customersDb`, other parts/);
    expect(markdown).not.toContain('no address is recorded');
  });

  it('lists the other stubs of the same operation', async () => {
    const markdown = await hoverOver(shipping, SHIPPING, PREPARE_SHIPMENT, 'customers delivers "alice@demo-shop.test" in "Paris"');

    expect(markdown).toContain('**Sibling steps** — same `customers.readDeliveryAddress`');
    expect(markdown).toContain('customers knows no address for {email:string}');
    // Set on the whole system, it stubs this operation too.
    expect(markdown).toContain('customers is unavailable');
  });
});

describe('completing a Given or a Then', () => {
  const featureUri = uriOf(path.join(CUSTOMERS, 'test/integration/features/accounts/completion-draft.feature'));

  it('offers each phrase with the system it touches, the phrases of a system together', async () => {
    customers.open(featureUri, 'Feature: Draft\n\n  Scenario: Draft\n    Given \n');
    const items = await customers.request<CompletionItem[]>('textDocument/completion', { textDocument: { uri: featureUri }, position: { line: 3, character: 10 } });
    const accountState = items.find((item) => item.label === '{customer} has an account with the password {password:string}');
    const bySortText = [...items].sort((left, right) => (left.sortText ?? left.label).localeCompare(right.sortText ?? right.label)).map((item) => item.labelDetails?.description ?? '');
    const groups = bySortText.filter((system, index) => system !== bySortText[index - 1]);

    expect(accountState?.labelDetails?.description).toBe('customersDb');
    expect(new Set(groups).size).toBe(groups.length);
  });
});

describe('the references of a step definition', () => {
  it('are the feature steps it reads, from its line in the steps file', async () => {
    const line = lineOf(CUSTOMERS, ACCOUNT_STEPS, "'no account is created'");
    const found = await customers.request<Location[]>('textDocument/references', {
      textDocument: { uri: uriOf(path.join(CUSTOMERS, ACCOUNT_STEPS)) },
      position: { line, character: 3 },
      context: { includeDeclaration: false },
    });
    const signUpLines = fs
      .readFileSync(path.join(CUSTOMERS, SIGN_UP), 'utf8')
      .split('\n')
      .flatMap((written, index) => (/^\s*And no account is created\s*$/.test(written) ? [index] : []));

    expect(found.filter((location) => location.uri === uriOf(path.join(CUSTOMERS, SIGN_UP))).map((location) => location.range.start.line)).toEqual(signUpLines);
    expect(found).toHaveLength(usesIn(CUSTOMERS, 'no account is created'));
  });
});
