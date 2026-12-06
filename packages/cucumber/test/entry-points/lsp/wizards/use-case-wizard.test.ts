import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const ACCOUNTS = 'test/integration/semantics/domains/accounts/use-cases.ts';
const SUPPORT = 'test/integration/semantics/domains/support/use-cases.ts';
const CLOSING_STEPS = 'test/integration/steps/closing.steps.ts';

const SUPPORT_USE_CASES = `import { UseCases } from '@semantic-cucumber/cucumber';

export const openTicket = UseCases.create({
  description: 'Open a ticket',
  http: {
    route: { method: 'POST', path: '/tickets' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});
`;

const STEPS = `import { When } from '@semantic-cucumber/cucumber';
import { deleteAccount } from '../semantics/domains/accounts/use-cases';

When.ActorPerforms('{actor} deletes the account twice', ({ actor }) => actor.performs(deleteAccount));
When.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAcc));
When.ActorPerforms('{actor} reads the account', ({ actor }) => actor.performs(deleteAccount));
`;

interface TextEdit {
  readonly range: { readonly start: { line: number; character: number }; readonly end: { line: number; character: number } };
  readonly newText: string;
}

let project: string;
let session: LspSession;
let steps: string;

const fileUri = (relative: string) => uriOf(path.join(project, relative));
const read = (relative: string) => fs.readFileSync(path.join(project, relative), 'utf8');

/** The text once the edits of a file are applied, the last first so that each keeps its place. */
function applied(text: string, edits: readonly TextEdit[]): string {
  const offsetOf = ({ line, character }: { line: number; character: number }) =>
    text
      .split('\n')
      .slice(0, line)
      .reduce((offset, written) => offset + written.length + 1, 0) + character;
  return [...edits]
    .sort((left, right) => offsetOf(right.range.start) - offsetOf(left.range.start))
    .reduce((result, edit) => result.slice(0, offsetOf(edit.range.start)) + edit.newText + result.slice(offsetOf(edit.range.end)), text);
}

const at = (line: number, start: number, end: number): WizardStart => ({ kind: 'useCase', at: { uri: steps, range: { start: { line, character: start }, end: { line, character: end } } } });
const start = (line = 4, from = 79, to = 87) => session.request<WizardState>('semanticCucumber/wizard/start', at(line, from, to));
const answer = (state: WizardState, step: string, value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
const check = (state: WizardState, step: string, value: string) => session.request<{ ok: boolean; message?: string }>('semanticCucumber/wizard/check', { session: state.session, step, value });
const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

async function answered(answers: readonly (readonly [string, string])[]): Promise<WizardState> {
  let state = await start();
  for (const [step, value] of answers) state = await answer(state, step, value);
  return state;
}

const TO_ACCOUNTS: readonly (readonly [string, string])[] = [
  ['file', ACCOUNTS],
  ['route', 'DELETE /customers/:id'],
  ['access', 'authenticated'],
  ['description', 'Close the account'],
];

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-use-case-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.mkdirSync(path.dirname(path.join(project, SUPPORT)), { recursive: true });
  fs.writeFileSync(path.join(project, SUPPORT), SUPPORT_USE_CASES);
  steps = fileUri(CLOSING_STEPS);
  session = await openSession(project);
  session.open(steps, STEPS);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('creating the use case a definition performs', () => {
  it('takes the name typed in performs( and asks for its domain, those this steps file performs first', async () => {
    const state = await start();

    expect(state).toMatchObject({ title: 'Create a use case', subject: 'actor.performs(closeAcc', recap: { lines: [] }, finished: false });
    expect(state.step).toEqual({
      kind: 'choice',
      id: 'file',
      label: 'Domain',
      question: 'Which domain does closeAcc belong to?',
      sections: [
        { label: 'Performed by this steps file', options: [{ id: ACCOUNTS, label: 'accounts', description: 'domains/accounts/use-cases.ts · 1 performed here · 8 use cases', tags: [] }] },
        { label: 'Other domains', options: [{ id: SUPPORT, label: 'support', description: 'domains/support/use-cases.ts · 1 use case', tags: [] }] },
      ],
      pinned: [{ id: 'new', label: 'New use cases file…', tags: [] }],
      filters: [],
    });
  });

  it('asks what the use case does when the name typed is taken, and names its constant from it', async () => {
    const asked = await start(3, 86, 99);
    const named = await answer(asked, 'intent', 'Kill the humans');

    expect(asked.step).toMatchObject({ kind: 'text', id: 'intent', label: 'Description', question: 'What the new use case does', value: '', placeholder: 'Delete a warehouse' });
    expect(await check(asked, 'intent', ' ')).toEqual({ ok: false, message: 'Required' });
    expect(named.recap.lines.map((line) => line.text)).toEqual(['Described as Kill the humans, named killHumans']);
    expect(named.step).toMatchObject({ id: 'file', question: 'Which domain does killHumans belong to?' });
  });

  it('does not ask what the use case does a second time once it is told', async () => {
    let state = await start(3, 86, 99);
    for (const [step, value] of [['intent', 'Kill the humans'], ...TO_ACCOUNTS.filter(([step]) => step !== 'description')] as const) state = await answer(state, step, value);

    expect(state.finished).toBe(true);
    expect(state.preview?.code).toContain("export const killHumans = UseCases.create({\n  description: 'Kill the humans',");
  });

  it('previews the description told, not one read from the name', async () => {
    let state = await start(3, 86, 99);
    for (const [step, value] of [['intent', 'Kill the humans'], ...TO_ACCOUNTS.slice(0, 2)] as const) state = await answer(state, step, value);

    expect(state.preview?.code).toContain("description: 'Kill the humans',");
  });

  it('asks for the name when the one the description gives is taken, proposing it', async () => {
    const state = await answer(await start(3, 86, 99), 'intent', 'Delete the account');

    expect(state.recap.lines.map((line) => line.text)).toEqual(['Described as Delete the account']);
    expect(state.step).toMatchObject({ kind: 'text', id: 'name', label: 'Name', question: 'The new use case', hint: 'The constant actor.performs( names.', value: 'deleteAccount', placeholder: 'deleteWarehouse' });
    expect(await check(state, 'name', 'deleteAccount')).toEqual({ ok: false, message: 'A use case already has this name' });
    expect(await check(state, 'name', 'close account')).toEqual({ ok: false, message: 'A constant name: deleteWarehouse' });
    expect(await check(state, 'name', 'closeAccount')).toEqual({ ok: true });
  });

  it('asks for the route, who may call it and what it does, never who performs it: any actor may try a route', async () => {
    const route = await answered(TO_ACCOUNTS.slice(0, 1));
    const access = await answer(route, 'route', 'DELETE /customers/:id');
    const description = await answer(access, 'access', 'authenticated');
    const described = await answer(description, 'description', 'Close the account');

    expect(route.step).toEqual({
      kind: 'text',
      id: 'route',
      label: 'Route',
      question: 'The route of closeAcc',
      hint: 'A method and a path; each :segment becomes a key of the input of exec, passed as params.',
      value: '',
      placeholder: 'DELETE /v1/warehouses/:id',
      chips: [],
      multiline: false,
    });
    expect(await check(route, 'route', 'DELETE customers')).toEqual({ ok: false, message: 'A method and a path: POST /v1/orders/:id' });
    expect(access.step).toMatchObject({
      kind: 'choice',
      id: 'access',
      question: 'Who may call DELETE /customers/:id?',
      sections: [
        {
          options: [
            { id: 'authenticated', label: 'Authenticated', description: 'A caller needs a token', tags: [] },
            { id: 'restricted', label: 'Restricted', description: 'A caller needs a token and a particular right', tags: [] },
            { id: 'public', label: 'Public', description: 'Nobody needs a token', tags: [] },
            { id: 'login', label: 'Login', description: 'Takes credentials and hands a token', tags: [] },
          ],
        },
      ],
    });
    expect(description.step).toMatchObject({ kind: 'text', id: 'description', question: 'What closeAcc does', hint: 'As the report reads it.', value: 'Close acc' });
    expect(await check(description, 'description', ' ')).toEqual({ ok: false, message: 'Required' });
    expect(described.finished).toBe(true);
  });

  it('previews the use case as soon as its route is known, in the format of its file, each line coming with its answer', async () => {
    const state = await answered(TO_ACCOUNTS.slice(0, 2));
    const accessed = await answered(TO_ACCOUNTS.slice(0, 3));

    expect(state.preview).toEqual({
      title: 'Use case preview',
      file: ACCOUNTS,
      code: [
        'export const closeAcc = UseCases.create({',
        '  http: {',
        "    route: { method: 'DELETE', path: '/customers/:id' },",
        '    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),',
        '  },',
        '});',
      ].join('\n'),
    });
    expect(accessed.preview?.code).toContain("    route: { method: 'DELETE', path: '/customers/:id' },\n    access: 'authenticated',");
  });

  it('recalls each answer and says what finishing does', async () => {
    const state = await answered(TO_ACCOUNTS);

    expect(state.recap.lines.map((line) => line.text)).toEqual([
      'In the accounts domain',
      'Route: DELETE /customers/:id',
      'Called by an authenticated caller',
      'Described as Close the account',
    ]);
    expect(state.summary).toEqual([]);
    expect(state.files?.map((file) => file.why)).toEqual(['Declares the use case closeAcc, imports included.', 'Puts closeAcc in actor.performs(…), imported.']);
    expect(state.finished).toBe(true);
  });

  it('declares the use case at the end of its file, no actor in it, and imports it where it is performed, the object of what its route needs opened', async () => {
    const result = await finish(await answered(TO_ACCOUNTS));
    const changes = (result.edit as { changes: Record<string, TextEdit[]> }).changes;
    const useCases = applied(read(ACCOUNTS), changes[fileUri(ACCOUNTS)] ?? []);
    const performing = applied(STEPS, changes[steps] ?? []);

    expect(useCases).toBe(
      `${read(ACCOUNTS)}
export const closeAcc = UseCases.create({
  description: 'Close the account',
  http: {
    route: { method: 'DELETE', path: '/customers/:id' },
    access: 'authenticated',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});
`,
    );
    expect(performing).toBe(
      STEPS.replace("import { deleteAccount } from '../semantics/domains/accounts/use-cases';", "import { closeAcc, deleteAccount } from '../semantics/domains/accounts/use-cases';").replace(
        "When.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAcc));",
        "When.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAcc, {}));",
      ),
    );
    expect(result.reveal).toEqual({ uri: steps, range: { start: { line: 4, character: 87 }, end: { line: 4, character: 87 } } });
  });

  it('creates a new use cases file beside the domains', async () => {
    const asked = await answer(await start(), 'file', 'new');
    const state = await answered([['file', 'new'], ['useCasesFile', 'closing/use-cases.ts'], ...TO_ACCOUNTS.slice(1, 4)]);
    const result = await finish(state);
    const created = fileUri('test/integration/semantics/domains/closing/use-cases.ts');

    expect(asked.step).toMatchObject({ kind: 'text', id: 'useCasesFile', question: 'The new use cases file', hint: 'In test/integration/semantics/domains', value: 'my-domain/use-cases.ts' });
    expect(state.recap.lines[0]?.text).toBe('In the closing domain');
    expect((await answered([['file', 'new'], ['useCasesFile', 'use-cases.ts']])).recap.lines[0]?.text).toBe('In domains/use-cases.ts');
    expect(await check(asked, 'useCasesFile', 'closing')).toEqual({ ok: false, message: 'A file path ending in .ts: shipping/use-cases.ts' });
    expect((result.edit as { documentChanges: unknown[] }).documentChanges).toEqual([
      { kind: 'create', uri: created },
      {
        textDocument: { uri: created, version: null },
        edits: [
          {
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
            newText: `import { UseCases } from '@semantic-cucumber/cucumber';

export const closeAcc = UseCases.create({
  description: 'Close the account',
  http: {
    route: { method: 'DELETE', path: '/customers/:id' },
    access: 'authenticated',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});
`,
          },
        ],
      },
      expect.objectContaining({ textDocument: { uri: steps, version: null } }),
    ]);
  });
});
