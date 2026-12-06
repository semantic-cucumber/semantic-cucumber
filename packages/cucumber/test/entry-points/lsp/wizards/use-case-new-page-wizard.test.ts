import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const ACCOUNTS = 'test/integration/semantics/domains/accounts/use-cases.ts';
const ACCOUNT_PAGE = 'test/integration/semantics/pages/account.page.ts';
const STATEMENT_PAGE = 'test/integration/semantics/pages/statement.page.ts';
const INIT = 'test/integration/semantics/init.ts';
const CLOSING_STEPS = 'test/integration/steps/closing.steps.ts';

const PAGES = `import { UI } from '@semantic-cucumber/cucumber';

export const AccountPage = UI.page({
  route: '/accounts/:accountId',
  description: 'An account',
  elements: { close: UI.components.button('Close this account') },
});
`;

const STEPS = `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('{actor} downloads the statement', ({ actor }) => actor.performs(getStat));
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

const at: WizardStart = { kind: 'useCase', at: { uri: '', range: { start: { line: 2, character: 84 }, end: { line: 2, character: 91 } } } };
const start = () => session.request<WizardState>('semanticCucumber/wizard/start', { ...at, at: { ...at.at, uri: steps } });
const answer = (state: WizardState, step: string, value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
const check = (state: WizardState, step: string, value: string) => session.request<{ ok: boolean; message?: string }>('semanticCucumber/wizard/check', { session: state.session, step, value });
const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

async function answered(answers: readonly (readonly [string, string])[]): Promise<WizardState> {
  let state = await start();
  for (const [step, value] of answers) state = await answer(state, step, value);
  return state;
}

const ON_A_NEW_PAGE: readonly (readonly [string, string])[] = [
  ['file', ACCOUNTS],
  ['page', 'new'],
  ['pageName', 'statement'],
  ['pageRoute', '/accounts/:accountId/statement'],
  ['pageScope', 'app-statement-page'],
  ['pageAccess', 'authenticated'],
  ['access', 'authenticated'],
  ['description', 'Get the statement'],
];

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-new-page-use-case-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.mkdirSync(path.dirname(path.join(project, ACCOUNT_PAGE)), { recursive: true });
  fs.writeFileSync(path.join(project, ACCOUNT_PAGE), PAGES);
  steps = fileUri(CLOSING_STEPS);
  session = await openSession(project);
  session.open(steps, STEPS);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('creating a use case played on a page the project does not declare yet', () => {
  it('offers a new page beside the declared ones', async () => {
    const page = await answered(ON_A_NEW_PAGE.slice(0, 1));

    expect(page.step).toMatchObject({ id: 'page', pinned: [{ id: 'new', label: 'New page…' }] });
  });

  // What `generate page` asks: its name, its route, its scope, who may see it — the last never guessed from the use case's access.
  it('asks its name, its route proposed from the name, its scope, then who may see it, before who may play the use case there', async () => {
    const name = await answered(ON_A_NEW_PAGE.slice(0, 2));
    const route = await answer(name, 'pageName', 'statement');
    const scope = await answer(route, 'pageRoute', '/accounts/:accountId/statement');
    const seen = await answer(scope, 'pageScope', 'app-statement-page');
    const access = await answer(seen, 'pageAccess', 'authenticated');

    expect(name.step).toMatchObject({ kind: 'text', id: 'pageName', question: "The new page's name" });
    expect(route.step).toMatchObject({ kind: 'text', id: 'pageRoute', question: 'The route of StatementPage', value: '/statement' });
    // No container is right for every front: the field is empty, the whole screen offered apart.
    expect(scope.step).toMatchObject({ kind: 'text', id: 'pageScope', question: 'The element StatementPage is shown in', value: '', chips: [{ chips: [{ label: 'UI.wholeScreen' }] }] });
    expect(seen.step).toMatchObject({
      kind: 'choice',
      id: 'pageAccess',
      question: 'Who may see StatementPage?',
      sections: [
        {
          options: [
            { id: 'authenticated', description: 'Only a signed-in user' },
            { id: 'public', description: 'Anyone, signed in or not' },
            { id: 'restricted', description: 'A signed-in user with a particular right' },
          ],
        },
      ],
    });
    expect(access.step).toMatchObject({ id: 'access', question: 'Who may play it on StatementPage?' });
  });

  it('refuses the name of a page already declared, a route with spaces and a route without its first /', async () => {
    const state = await answered(ON_A_NEW_PAGE.slice(0, 2));

    expect(await check(state, 'pageName', 'account')).toEqual({ ok: false, message: `AccountPage is already a page, in ${ACCOUNT_PAGE}` });
    expect(await check(state, 'pageName', '  ')).toEqual({ ok: false, message: 'A name made of words: statement' });
    expect(await check(state, 'pageName', 'statement')).toEqual({ ok: true });
    expect(await check(state, 'pageRoute', 'accounts statement')).toEqual({ ok: false, message: 'A route from its first /, without spaces: /accounts/:accountId' });
    expect(await check(state, 'pageRoute', '/accounts/:accountId/statement')).toEqual({ ok: true });
    expect(await check(state, 'pageRoute', 'accounts/:accountId/statement')).toEqual({ ok: false, message: 'A route from its first /: /accounts/:accountId/statement' });
  });

  it('refuses an empty scope and a selector the browser does not understand', async () => {
    const state = await answered(ON_A_NEW_PAGE.slice(0, 4));

    expect(await check(state, 'pageScope', '  ')).toEqual({ ok: false, message: 'The CSS selector of the element the page is shown in, or UI.wholeScreen' });
    expect(await check(state, 'pageScope', 'main >> .lines')).toEqual({ ok: false, message: '>> is no CSS the browser understands. Type a CSS selector' });
    expect(await check(state, 'pageScope', 'app-statement-page')).toEqual({ ok: true });
    expect(await check(state, 'pageScope', 'UI.wholeScreen')).toEqual({ ok: true });
  });

  it('previews the use case opening the new page once the page is described', async () => {
    const state = await answered(ON_A_NEW_PAGE.slice(0, 5));

    expect(state.preview?.code).toContain('exec: async (actor, { accountId }: { accountId: string }) => {\n      await actor.open(StatementPage, { accountId });');
  });

  it('declares a page shown on the whole screen when that is chosen beside the empty field', async () => {
    const onTheWholeScreen = ON_A_NEW_PAGE.map(([step, value]) => (step === 'pageScope' ? (['pageScope', 'UI.wholeScreen'] as const) : ([step, value] as const)));
    const state = await answered(onTheWholeScreen);

    expect(state.recap.lines.map((line) => line.text)).toContain('On the whole screen');
    expect(state.files?.find((file) => file.path === STATEMENT_PAGE)?.after).toContain("  route: '/accounts/:accountId/statement',\n  scope: UI.wholeScreen,\n");
  });

  it('says where it stands while the page is declared', async () => {
    const state = await answered(ON_A_NEW_PAGE.slice(0, 3));

    expect(state.recap.heading).toBe('Declaring the page — Route (2/4)');
  });

  it('recalls each answer, what concerns the page one level in', async () => {
    const state = await answered(ON_A_NEW_PAGE);

    expect(state.recap.lines.map((line) => [line.text, line.depth ?? 0])).toEqual([
      ['In the accounts domain', 0],
      ['Opens a new page', 0],
      ['Named StatementPage, in pages/statement.page.ts', 1],
      ['At /accounts/:accountId/statement', 1],
      ['Shown in app-statement-page', 1],
      ['Seen by a signed-in user only', 1],
      ['Played by a signed-in user', 0],
      ['Described as Get the statement', 0],
    ]);
    expect(state.finished).toBe(true);
  });

  it('declares the page as generate page does, lists it in init.ts, and imports it in the use case', async () => {
    const state = await answered(ON_A_NEW_PAGE);
    const result = await finish(state);
    const edit = result.edit as { changes?: Record<string, TextEdit[]>; documentChanges?: unknown[] };
    const changes = edit.changes ?? {};
    const pageCreated = (edit.documentChanges ?? []).flatMap((change) => {
      const edits = (change as { textDocument?: { uri: string }; edits?: TextEdit[] }).textDocument?.uri === fileUri(STATEMENT_PAGE) ? (change as { edits: TextEdit[] }).edits : [];
      return edits.map((written) => written.newText);
    });
    const allEdits = (uri: string): TextEdit[] => [
      ...(changes[uri] ?? []),
      ...(edit.documentChanges ?? []).flatMap((change) => ((change as { textDocument?: { uri: string } }).textDocument?.uri === uri ? (change as { edits: TextEdit[] }).edits : [])),
    ];

    expect(pageCreated.join('')).toBe(
      [
        "import { UI } from '@semantic-cucumber/cucumber';",
        '',
        'export const StatementPage = UI.page({',
        "  route: '/accounts/:accountId/statement',",
        "  scope: UI.by.css('app-statement-page'),",
        "  access: 'authenticated',",
        "  description: 'Statement',",
        '  elements: {},',
        '});',
        '',
      ].join('\n'),
    );
    const init = applied(read(INIT), allEdits(fileUri(INIT)));
    expect(init).toContain("import { StatementPage } from './pages/statement.page';");
    expect(init).toContain('pages: [StatementPage]');
    expect(applied(read(ACCOUNTS), allEdits(fileUri(ACCOUNTS)))).toContain("import { StatementPage } from '../../pages/statement.page';");
  });

  it('lists the files it writes, the use case first, each with what it brings and its text before and after', async () => {
    const state = await answered(ON_A_NEW_PAGE);

    expect(state.files?.map((file) => [file.path, file.created, file.why])).toEqual([
      [ACCOUNTS, false, 'Declares the use case getStat, imports included.'],
      [STATEMENT_PAGE, true, 'Declares the page StatementPage.'],
      [INIT, false, 'Lists StatementPage among the pages, so that scenarios can open it.'],
      [CLOSING_STEPS, false, 'Puts getStat in actor.performs(…), imported.'],
    ]);
    expect(state.files?.[2]).toMatchObject({ uri: fileUri(INIT), before: read(INIT) });
    expect(state.files?.[2]?.after).toContain('pages: [StatementPage]');
    expect(state.files?.[1]).not.toHaveProperty('before');
    expect(state.summary).toEqual([]);
  });

  it('lists no file while a question is left', async () => {
    expect((await answered(ON_A_NEW_PAGE.slice(0, 3))).files).toBeUndefined();
  });
});
