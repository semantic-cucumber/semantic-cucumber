import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CodeLens, Location } from 'vscode-languageserver-protocol';
import { CUSTOMERS, inCustomers, openSession, type LspSession } from './lsp-session';

const DELETE_ACCOUNT = 'test/integration/features/accounts/delete-account.feature';
const ACCOUNT_STEPS = 'test/integration/steps/accounts.steps.ts';
const USE_CASES = 'test/integration/semantics/domains/accounts/use-cases.ts';
const CUSTOMERS_DB = 'test/integration/semantics/domains/accounts/views/customers.db.ts';
const CUSTOMER_ACTOR = 'test/integration/semantics/actors/customer.actor.ts';
const INIT = 'test/integration/semantics/init.ts';
const DRAFT_STEPS = 'test/integration/steps/lens-draft.steps.ts';
const DRAFT_FEATURE = 'test/integration/features/accounts/lens-draft.feature';

const linesOf = (relative: string) => fs.readFileSync(path.join(CUSTOMERS, relative), 'utf8').split('\n');

/** The 0-based line where `text` is written in a file of customers. */
function lineOf(relative: string, text: string): number {
  const line = linesOf(relative).findIndex((written) => written.includes(text));
  if (line < 0) throw new Error(`${text} is not in ${relative}`);
  return line;
}

const FEATURES = 'test/integration/features';

/** Every step of the project's features written so, with the heading of its scenario. */
function stepsWriting(step: string): { uri: string; line: number; scenario: string }[] {
  const files = fs.readdirSync(path.join(CUSTOMERS, FEATURES), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.feature')).sort();
  return files.flatMap((file) => {
    const relative = path.join(FEATURES, file);
    let heading = '';
    return linesOf(relative).flatMap((written, line) => {
      if (/^\s*Scenario/.test(written)) heading = `${relative}:${line}`;
      return new RegExp(`^\\s*(Given|When|Then|And|But)\\s+${step}\\s*$`).test(written) ? [{ uri: inCustomers(relative), line, scenario: heading }] : [];
    });
  });
}

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
  session.open(inCustomers(DRAFT_STEPS), ["import { Then, When } from '@cucumber/cucumber';", '', "When('Alice does it the old way', () => {});", "Then('nobody uses this step', () => {});", ''].join('\n'));
  session.open(inCustomers(DRAFT_FEATURE), ['Feature: Draft', '', '  Scenario: The old way', '    Given Alice is a customer', '    When Alice does it the old way', ''].join('\n'));
});

afterAll(async () => {
  await session.shutdown();
});

const lensesOf = (relative: string) => session.request<CodeLens[]>('textDocument/codeLens', { textDocument: { uri: inCustomers(relative) } });
const onLine = (lenses: readonly CodeLens[], line: number) => lenses.filter((lens) => lens.range.start.line === line);
const locationsOf = (lens: CodeLens | undefined) => (lens?.command?.arguments?.[0] as { locations: Location[] } | undefined)?.locations ?? [];

describe('the lenses of a feature', () => {
  const opensTheComposer = (lens: CodeLens) => (lens.command?.arguments?.[0] as { kind?: string } | undefined)?.kind === 'composer';

  // The composer is not delivered with 0.1.0: no lens leads to it, over a migrated scenario or a plain one.
  it('open no scenario in the composer, migrated or still to migrate', async () => {
    const lenses = [...(await lensesOf(DELETE_ACCOUNT)), ...(await lensesOf(DRAFT_FEATURE))];

    expect(lenses.filter(opensTheComposer)).toEqual([]);
  });

  it('offer no new scenario over the feature line', async () => {
    expect(onLine(await lensesOf(DELETE_ACCOUNT), 0)).toEqual([]);
  });
});

describe('the lenses of the code', () => {
  it('count the steps and scenarios a definition plays, and list them', async () => {
    const lens = onLine(await lensesOf(ACCOUNT_STEPS), lineOf(ACCOUNT_STEPS, "'no account is created'")).find((each) => each.command?.title.includes('step'));
    const written = stepsWriting('no account is created');
    const scenarios = new Set(written.map((step) => step.scenario)).size;

    expect(lens?.command?.title).toBe(`${written.length} steps · ${scenarios} scenarios`);
    expect(lens?.command?.command).toBe('semanticCucumber.showLocations');
    expect(locationsOf(lens).map((location) => ({ uri: location.uri, line: location.range.start.line }))).toEqual(written.map(({ uri, line }) => ({ uri, line })));
  });

  it('say a definition no step uses', async () => {
    const lenses = onLine(await lensesOf(DRAFT_STEPS), 3);

    expect(lenses).toContainEqual(expect.objectContaining({ command: expect.objectContaining({ title: '⚠ unused', command: 'semanticCucumber.showLocations' }) }));
  });

  it('count the siblings of a definition, the steps on the same part of the same system', async () => {
    const lens = onLine(await lensesOf(ACCOUNT_STEPS), lineOf(ACCOUNT_STEPS, "'an account is created for")).find((each) => each.command?.title.includes('same part'));
    const siblingLines = ["'no account is created'", "'no account is changed'", "'the account of {customer} is anonymized'"].map((phrase) => lineOf(ACCOUNT_STEPS, phrase));

    expect(lens?.command?.title).toBe('3 definitions on the same part');
    expect(locationsOf(lens).map((location) => location.range.start.line)).toEqual(siblingLines);
  });

  it('count the scenarios that play a use case', async () => {
    const lens = onLine(await lensesOf(USE_CASES), lineOf(USE_CASES, 'export const deleteAccount')).find((each) => each.command?.title.startsWith('played'));
    const headings = ['Scenario: A customer deletes the account', 'Scenario: A visitor cannot delete an account'].map((heading) => lineOf(DELETE_ACCOUNT, heading));

    expect(lens?.command?.title).toBe('played in 2 scenarios');
    expect(locationsOf(lens).map((location) => location.range.start.line)).toEqual(headings);
  });

  it('count the scenarios that set up and check a system, apart', async () => {
    const titles = onLine(await lensesOf(CUSTOMERS_DB), lineOf(CUSTOMERS_DB, 'export const customersDb')).map((lens) => lens.command?.title);

    expect(titles).toEqual([expect.stringMatching(/^set up in \d+ scenarios$/), expect.stringMatching(/^checked in \d+ scenarios$/)]);
  });

  it('count the scenarios an actor appears in', async () => {
    const titles = onLine(await lensesOf(CUSTOMER_ACTOR), lineOf(CUSTOMER_ACTOR, 'export class Customer')).map((lens) => lens.command?.title);

    expect(titles).toContainEqual(expect.stringMatching(/^appears in \d+ scenarios$/));
  });

  it('open the view of an actor from its class', async () => {
    expect(onLine(await lensesOf(CUSTOMER_ACTOR), lineOf(CUSTOMER_ACTOR, 'export class Customer'))).toContainEqual(
      expect.objectContaining({ command: { title: 'Actor view', command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target: 'customer' }] } }),
    );
  });

  it('open the view of each actor from its entry in the map, named when the entries share a line', async () => {
    const roster = onLine(await lensesOf(INIT), lineOf(INIT, 'actors: {'));
    for (const [type, title] of [['customer', 'Actor view: Customer'], ['support agent', 'Actor view: Support agent'], ['visitor', 'Actor view: Visitor'], ['internal service', 'Actor view: Internal service']]) {
      expect(roster).toContainEqual(expect.objectContaining({ command: { title, command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target: type }] } }));
    }
  });

  it('open the view of every actor from the map initSemantics registers', async () => {
    expect(onLine(await lensesOf(INIT), lineOf(INIT, 'actors: {'))).toContainEqual(
      expect.objectContaining({ command: { title: 'Actor view — all actors', command: 'semanticCucumber.openView', arguments: [{ kind: 'actors', target: 'all' }] } }),
    );
  });
});
