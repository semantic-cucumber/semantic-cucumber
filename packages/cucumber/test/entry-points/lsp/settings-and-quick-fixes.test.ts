import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CodeAction, CodeLens, CompletionItem, Diagnostic, Hover, SemanticTokens } from 'vscode-languageserver-protocol';
import { CUSTOMERS, inCustomers, openSession, type LspSession } from './lsp-session';

const DELETE_ACCOUNT = 'test/integration/features/accounts/delete-account.feature';
const SIGN_UP = 'test/integration/features/accounts/sign-up.feature';
const ACCOUNT_STEPS = 'test/integration/steps/accounts.steps.ts';
const DRAFT_STEPS = 'test/integration/steps/fix-draft.steps.ts';
const DRAFT_FEATURE = 'test/integration/features/accounts/fix-draft.feature';

const draftSteps = [
  "import { When } from '@cucumber/cucumber';",
  "import { When as SemanticWhen } from '@semantic-cucumber/cucumber';",
  '',
  "When('Alice does it the old way', () => {});",
  "SemanticWhen.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAccount));",
  "SemanticWhen.ActorPerforms('{actor} reopens the account', ({ actor }) => actor.performs(reo));",
  '',
].join('\n');
const draftFeature = ['Feature: Draft', '', '  Scenario: The old way', '    Given Alice is a customer', '    When Alice does it the old way', '    Then nobody wrote this step', ''].join('\n');

const lineOf = (text: string, written: string) => text.split('\n').findIndex((line) => line.includes(written));

let session: LspSession;

beforeAll(async () => {
  session = await openSession(CUSTOMERS);
  session.open(inCustomers(DRAFT_STEPS), draftSteps);
  session.open(inCustomers(DRAFT_FEATURE), draftFeature);
});

afterAll(async () => {
  await session.shutdown();
});

describe('the quick fixes', () => {
  it('migrate a plain step through the definition wizard', async () => {
    const range = { start: { line: 4, character: 9 }, end: { line: 4, character: 30 } };
    const actions = await session.request<CodeAction[]>('textDocument/codeAction', {
      textDocument: { uri: inCustomers(DRAFT_FEATURE) },
      range,
      context: { diagnostics: [{ range, code: 'plain', source: 'semantic-cucumber', message: 'Plain Cucumber step, not migrated yet', severity: 4 }] },
    });

    expect(actions).toEqual([
      expect.objectContaining({
        title: 'Migrate this step…',
        kind: 'quickfix',
        command: { title: 'Migrate this step…', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'definition', at: { uri: inCustomers(DRAFT_FEATURE), range } }] },
      }),
    ]);
  });

  it('create the use case a definition performs and TypeScript does not know', async () => {
    const line = lineOf(draftSteps, 'closeAccount');
    const start = (draftSteps.split('\n')[line] ?? '').indexOf('closeAccount');
    const range = { start: { line, character: start }, end: { line, character: start + 'closeAccount'.length } };
    const actions = await session.request<CodeAction[]>('textDocument/codeAction', {
      textDocument: { uri: inCustomers(DRAFT_STEPS) },
      range,
      context: { diagnostics: [{ range, code: 2304, source: 'ts', message: "Cannot find name 'closeAccount'.", severity: 1 }] },
    });

    expect(actions).toEqual([
      expect.objectContaining({
        title: 'Create the use case closeAccount…',
        kind: 'quickfix',
        isPreferred: true,
        command: { title: 'Create the use case closeAccount…', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'useCase', at: { uri: inCustomers(DRAFT_STEPS), range } }] },
      }),
    ]);
  });

  it('leave alone a name TypeScript does not know elsewhere than in performs', async () => {
    const range = { start: { line: 4, character: 0 }, end: { line: 4, character: 12 } };
    const actions = await session.request<CodeAction[]>('textDocument/codeAction', {
      textDocument: { uri: inCustomers(DRAFT_STEPS) },
      range,
      context: { diagnostics: [{ range, code: 2304, source: 'ts', message: "Cannot find name 'SemanticWhen'.", severity: 1 }] },
    });

    expect(actions).toEqual([]);
  });
});

describe('completing the use case a definition performs', () => {
  it('offers a new use case named as typed so far', async () => {
    const line = lineOf(draftSteps, 'performs(reo)');
    const end = (draftSteps.split('\n')[line] ?? '').indexOf('performs(reo') + 'performs(reo'.length;
    const range = { start: { line, character: end - 3 }, end: { line, character: end } };
    const items = await session.request<CompletionItem[]>('textDocument/completion', { textDocument: { uri: inCustomers(DRAFT_STEPS) }, position: { line, character: end } });

    expect(items).toEqual([
      expect.objectContaining({
        label: 'New use case…',
        filterText: 'reo',
        textEdit: { range, newText: 'reo' },
        command: { title: 'New use case…', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'useCase', at: { uri: inCustomers(DRAFT_STEPS), range } }] },
      }),
    ]);
  });
});

describe('what the settings turn off, the server does not send', () => {
  const featureText = fs.readFileSync(path.join(CUSTOMERS, SIGN_UP), 'utf8');
  const created = lineOf(featureText, 'an account is created for');

  beforeAll(() => {
    session.configure({
      featureFiles: { undefinedSteps: false, siblingHovers: false, actorColors: false, migrationStatusBar: false },
      code: { usageLenses: false },
      dimPlainSteps: false,
    });
  });

  it('the steps no definition reads, and those still plain', async () => {
    expect(await session.diagnostics(inCustomers(DRAFT_FEATURE), (all) => all.length === 0)).toEqual([]);
  });

  it('the sibling steps of a hover', async () => {
    await vi.waitFor(async () => {
      const hover = await session.request<Hover | null>('textDocument/hover', { textDocument: { uri: inCustomers(SIGN_UP) }, position: { line: created, character: 20 } });
      expect((hover?.contents as { value: string }).value).not.toContain('Sibling steps');
    });
  });

  it('the colours of the actors', async () => {
    await vi.waitFor(async () => {
      const tokens = await session.request<SemanticTokens>('textDocument/semanticTokens/full', { textDocument: { uri: inCustomers(DELETE_ACCOUNT) } });
      expect(tokens.data).toEqual([]);
    });
  });

  it('the migration count of the status bar', async () => {
    await vi.waitFor(async () => expect(await session.request('semanticCucumber/featureSummary', { uri: inCustomers(DELETE_ACCOUNT) })).toBeNull());
  });

  it('the usage lenses of the code', async () => {
    await vi.waitFor(async () => {
      const lenses = await session.request<CodeLens[]>('textDocument/codeLens', { textDocument: { uri: inCustomers(ACCOUNT_STEPS) } });
      expect(lenses.filter((lens) => / steps? · /.test(lens.command?.title ?? ''))).toEqual([]);
    });
  });

  it('and sends it again once turned back on', async () => {
    session.configure({});

    const diagnostics: readonly Diagnostic[] = await session.diagnostics(inCustomers(DRAFT_FEATURE), (all) => all.some((d) => d.code === 'undefined'));
    expect(diagnostics.map((d) => d.code).sort()).toEqual(['plain', 'undefined']);
  });
});
