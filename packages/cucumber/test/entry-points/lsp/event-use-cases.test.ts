import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Location, ScenarioSearchView } from '../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from './lsp-session';

const NOTIFICATIONS = path.resolve(CUSTOMERS, '../notifications');
const USE_CASES = 'test/integration/semantics/domains/notification/use-cases.ts';
const NOTIFY = 'test/integration/features/notification/notify-customer.feature';

let project: string;
let session: LspSession;

const lineOf = (relative: string, text: string) => fs.readFileSync(path.join(project, relative), 'utf8').split('\n').findIndex((written) => written.includes(text));

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-event-use-cases-'));
  fs.cpSync(path.join(NOTIFICATIONS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(NOTIFICATIONS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  session = await openSession(project);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

type Lens = { range: { start: { line: number } }; command?: { title: string; arguments?: unknown[] } };
const lensesOf = (relative: string) => session.request<Lens[]>('textDocument/codeLens', { textDocument: { uri: uriOf(path.join(project, relative)) } });

describe('a use case an event triggers', () => {
  it('counts above its declaration the scenarios its tag names, as the report does', async () => {
    const lenses = await lensesOf(USE_CASES);
    const titleAt = (constant: string) => lenses.find((lens) => lens.range.start.line === lineOf(USE_CASES, `export const ${constant} `))?.command?.title;

    expect(titleAt('mailOrderConfirmation')).toBe('played in 3 scenarios');
    expect(titleAt('tellParcelLeft')).toBe('played in 3 scenarios');
  });

  it('is referenced by the When that delivers its event, in each scenario its tag names', async () => {
    const line = lineOf(USE_CASES, 'export const mailOrderConfirmation');
    const found = await session.request<Location[]>('textDocument/references', {
      textDocument: { uri: uriOf(path.join(project, USE_CASES)) },
      position: { line, character: 'export const '.length + 2 },
      context: { includeDeclaration: false },
    });
    const at = (relative: string) => found.filter((location) => location.uri === uriOf(path.join(project, relative))).map((location) => location.range.start.line);

    expect(at(NOTIFY)).toEqual([lineOf(NOTIFY, 'When inventory announces that an order is confirmed:'), 34, 42]);
  });

  it('is shown above each scenario that plays it', async () => {
    const lenses = await lensesOf(NOTIFY);

    expect(lenses.find((lens) => lens.range.start.line === lineOf(NOTIFY, 'Scenario: A confirmed order is mailed'))?.command?.title).toBe('▶ Mail the customer that the order is confirmed');
  });

  it('is a value of the use case facet of the search, counted on the scenarios that play it', async () => {
    const view = await session.request<ScenarioSearchView>('semanticCucumber/scenarioSearch', { text: '', ranking: 'all', filters: {} });

    expect(view.facets.find((facet) => facet.group === 'action')?.values).toContainEqual({
      value: 'Mail the customer that the order is confirmed',
      label: 'Mail the customer that the order is confirmed',
      count: 3,
      picked: false,
    });
  });

  it('counts each scenario of a feature whose Background delivers its event', async () => {
    const uri = uriOf(path.join(project, 'test/integration/features/notification/background-event.feature'));
    const delivered = fs.readFileSync(path.join(project, NOTIFY), 'utf8').split('\n').slice(10, 14).join('\n');
    session.open(uri, `@use-case:mailOrderConfirmation\nFeature: Background event\n\n  Background:\n${delivered}\n\n  Scenario: One\n    Then no mail is sent about the order "o-1"\n\n  Scenario: Two\n    Then no mail is sent about the order "o-1"\n`);
    try {
      await session.diagnostics(uri, () => true);
      const lenses = await lensesOf(USE_CASES);

      expect(lenses.find((lens) => lens.range.start.line === lineOf(USE_CASES, 'export const mailOrderConfirmation '))?.command?.title).toBe('played in 5 scenarios');
    } finally {
      session.closeDocument(uri);
    }
  });

  it('is shown above the scenario that plays it in a feature typed since its analysis', async () => {
    const uri = uriOf(path.join(project, NOTIFY));
    const moved = fs.readFileSync(path.join(project, NOTIFY), 'utf8').replace('Feature: Tell the customer how their order goes\n', 'Feature: Tell the customer how their order goes\n\n\n\n\n\n\n\n\n');
    session.open(uri, moved);
    try {
      const lenses = await lensesOf(NOTIFY);
      const titleAbove = (heading: string) => lenses.find((lens) => lens.range.start.line === moved.split('\n').findIndex((line) => line.includes(heading)))?.command?.title;

      expect(titleAbove('Scenario: A stock shortage')).toBe('▶ Tell the customer the order awaits stock');
      expect(titleAbove('Scenario: A confirmed order is mailed')).toBe('▶ Mail the customer that the order is confirmed');
    } finally {
      session.closeDocument(uri);
    }
  });

  it('shows above each of two scenarios of one name the use case its own tag names', async () => {
    const uri = uriOf(path.join(project, 'test/integration/features/notification/homonyms.feature'));
    const lines = fs.readFileSync(path.join(project, NOTIFY), 'utf8').split('\n');
    const feature = [
      'Feature: Homonyms',
      '',
      '  @use-case:mailOrderConfirmation',
      '  Scenario: Same',
      ...lines.slice(10, 14),
      '',
      '  @use-case:tellOrderAwaitsStock',
      '  Scenario: Same',
      ...lines.slice(19, 23),
      '',
    ].join('\n');
    session.open(uri, feature);
    try {
      await session.diagnostics(uri, () => true);
      const lenses = await session.request<Lens[]>('textDocument/codeLens', { textDocument: { uri } });
      const above = (line: number) => lenses.filter((lens) => lens.range.start.line === line && lens.command?.title.startsWith('▶')).map((lens) => lens.command?.title);

      expect([above(3), above(10)]).toEqual([['▶ Mail the customer that the order is confirmed'], ['▶ Tell the customer the order awaits stock']]);
    } finally {
      session.closeDocument(uri);
    }
  });
});

