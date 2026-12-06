import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const ACCOUNTS = 'test/integration/semantics/domains/accounts/use-cases.ts';
const ACCOUNT_PAGE = 'test/integration/semantics/pages/account.page.ts';
const CLOSING_STEPS = 'test/integration/steps/closing.steps.ts';

const PAGES = `import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const AccountPage = UI.page({
  route: '/accounts/:accountId',
  description: 'An account',
  elements: { close: UI.components.button('Close this account') },
});

export const HomePage = UI.page({ route: '/', description: 'The home page' });

export const SignInRequiredPage = UI.page({ route: '/sign-in-required', role: PageRole.UNAUTHENTICATED, description: 'Sign in required' });
`;

const STEPS = `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAcc));
`;

const NAMING_STEPS = 'test/integration/steps/naming.steps.ts';
const NAMING = `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('{actor} closes the account {accountId}', ({ actor, accountId }) => actor.performs(closeAcc));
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

const at: WizardStart = { kind: 'useCase', at: { uri: '', range: { start: { line: 2, character: 79 }, end: { line: 2, character: 87 } } } };
const start = () => session.request<WizardState>('semanticCucumber/wizard/start', { ...at, at: { ...at.at, uri: steps } });
const answer = (state: WizardState, step: string, value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

async function answered(answers: readonly (readonly [string, string])[]): Promise<WizardState> {
  let state = await start();
  for (const [step, value] of answers) state = await answer(state, step, value);
  return state;
}

const ON_SCREEN: readonly (readonly [string, string])[] = [
  ['file', ACCOUNTS],
  ['page', 'AccountPage'],
  ['access', 'authenticated'],
  ['description', 'Close the account'],
];

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-screen-use-case-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.mkdirSync(path.dirname(path.join(project, ACCOUNT_PAGE)), { recursive: true });
  fs.writeFileSync(path.join(project, ACCOUNT_PAGE), PAGES);
  steps = fileUri(CLOSING_STEPS);
  session = await openSession(project);
  session.open(steps, STEPS);
  session.open(fileUri(NAMING_STEPS), NAMING);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('creating a use case played on the screen, in a project that declares pages', () => {
  // A front serves no route: an actor's use case there is played on the screen, never an HTTP call the test makes.
  // A page a refusal lands on is where a use case ends, never the page it opens.
  it('goes from its domain straight to the page it opens first among the content pages declared, then who may play it there', async () => {
    const page = await answered(ON_SCREEN.slice(0, 1));
    const access = await answer(page, 'page', 'AccountPage');

    expect(page.step).toMatchObject({
      kind: 'choice',
      id: 'page',
      question: 'The page closeAcc opens first',
      sections: [
        {
          options: [
            { id: 'AccountPage', label: 'AccountPage', description: '/accounts/:accountId', tags: [] },
            { id: 'HomePage', label: 'HomePage', description: '/', tags: [] },
          ],
        },
      ],
    });
    expect(access.step).toMatchObject({
      kind: 'choice',
      id: 'access',
      question: 'Who may play it on AccountPage?',
      sections: [
        {
          options: [
            { id: 'authenticated', description: 'The user is signed in' },
            { id: 'restricted', description: 'The user is signed in and has a particular right' },
            { id: 'public', description: 'Anyone, signed in or not' },
            { id: 'login', description: 'Signs the user in' },
          ],
        },
      ],
    });
  });

  it('previews the use case once its page is known, opening it first', async () => {
    const state = await answered(ON_SCREEN.slice(0, 2));

    expect(state.preview).toEqual({
      title: 'Use case preview',
      file: ACCOUNTS,
      code: [
        'export const closeAcc = UseCases.create({',
        '  ui: {',
        '    exec: async (actor, { accountId }: { accountId: string }) => {',
        '      await actor.open(AccountPage, { accountId });',
        '    },',
        '  },',
        '});',
      ].join('\n'),
    });
  });

  it('recalls each answer', async () => {
    const state = await answered(ON_SCREEN);

    expect(state.recap.lines.map((line) => line.text)).toEqual([
      'In the accounts domain',
      'Opens AccountPage',
      'Played by a signed-in user',
      'Described as Close the account',
    ]);
    expect(state.finished).toBe(true);
  });

  it('declares the use case at the end of its file, its page imported and its exec naming the type of no actor', async () => {
    const result = await finish(await answered(ON_SCREEN));
    const changes = (result.edit as { changes: Record<string, TextEdit[]> }).changes;
    const useCases = applied(read(ACCOUNTS), changes[fileUri(ACCOUNTS)] ?? []);

    expect(useCases).toContain("import { AccountPage } from '../../pages/account.page';\n");
    expect(useCases.endsWith(
      [
        'export const closeAcc = UseCases.create({',
        "  description: 'Close the account',",
        '  ui: {',
        "    access: 'authenticated',",
        '    exec: async (actor, { accountId }: { accountId: string }) => {',
        '      await actor.open(AccountPage, { accountId });',
        '    },',
        '  },',
        '});',
        '',
      ].join('\n'),
    )).toBe(true);
  });

  it('opens the object of what the route of its page needs, and says nothing above the call', async () => {
    const result = await finish(await answered(ON_SCREEN));
    const changes = (result.edit as { changes: Record<string, TextEdit[]> }).changes;

    expect(applied(STEPS, changes[steps] ?? [])).toContain("When.ActorPerforms('{actor} closes the account', ({ actor }) => actor.performs(closeAcc, {}));");
    expect(applied(STEPS, changes[steps] ?? [])).not.toContain('still to be passed');
  });

  it('places no value of the step under a key, even one named as the route needs it: the author says which goes where', async () => {
    const naming = fileUri(NAMING_STEPS);
    const column = NAMING.split('\n')[2]!.indexOf('closeAcc');
    let state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'useCase', at: { uri: naming, range: { start: { line: 2, character: column }, end: { line: 2, character: column + 8 } } } });
    for (const [step, value] of ON_SCREEN) state = await answer(state, step, value);
    const changes = (( await finish(state)).edit as { changes: Record<string, TextEdit[]> }).changes;
    const written = applied(NAMING, changes[naming] ?? []);

    expect(written).toContain("({ actor, accountId }) => actor.performs(closeAcc, {}));");
    expect(written).not.toContain('//');
  });
});
