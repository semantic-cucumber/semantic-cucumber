import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardMove, WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, inCustomers, openSession, uriOf, type LspSession } from '../lsp-session';

const CLOSE_ACCOUNT = inCustomers('test/integration/features/accounts/close-account.feature');

const UNPRESENTED_BOB = `Feature: Close an account

  Scenario: Bob deletes the account
    When Bob deletes the account
    Then Bob receives 204
`;

const GIVEN_BEFORE_BOB = `Feature: Close an account

  Scenario: Bob deletes the account
    Given Bob has an account with the password "correct horse"
    When Bob deletes the account
`;

const BACKGROUND_WITH_BOB = `Feature: Close an account

  Background:
    Given Bob is a customer

  Scenario: Bob deletes the account
    When Bob deletes the account
`;

const atLine = (uri: string, line: number): WizardStart => ({ kind: 'presentation', at: { uri, range: { start: { line, character: 0 }, end: { line, character: 0 } } } });
const insertion = (line: number, newText: string) => ({ range: { start: { line, character: 0 }, end: { line, character: 0 } }, newText });

let session: LspSession;

beforeAll(async () => {
  session = await openSession();
});

afterAll(async () => {
  await session.shutdown();
});

let version = 1;
/** The feature as the editor holds it: opened once, then changed, as a client does. */
const start = (uri: string, text: string, line: number) => {
  if (version === 1) session.open(uri, text);
  else session.change(uri, version, text);
  version += 1;
  return session.request<WizardState>('semanticCucumber/wizard/start', atLine(uri, line));
};
const move = (state: WizardState, wizardMove: WizardMove) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: wizardMove });
const answer = (state: WizardState, value: string) => move(state, { kind: 'answer', step: 'who', value });
const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

describe('presenting a name no step presented', () => {
  it('asks who the name is, among the actor types of the project, each with its kind', async () => {
    const state = await start(CLOSE_ACCOUNT, UNPRESENTED_BOB, 3);

    expect(state).toMatchObject({ title: 'Present an actor', subject: 'When Bob deletes the account', recap: { lines: [] }, finished: false });
    expect(state.labels).toEqual({
      back: 'Back',
      cancel: 'Cancel',
      next: 'Continue',
      finish: 'Create',
      ready: 'Ready to write',
      filter: 'Type to filter',
      nothingMatches: 'Nothing matches',
      nothingDeclared: 'Nothing declared yet',
      changeAnswer: 'Change this answer',
      writeLater: 'Write it later: the step is listed as left to write',
      files: 'Files',
      created: 'created',
      modified: 'modified',
      showFile: 'Show the code to be written beside the current one',
      discardAnswers: 'Discard the answers given?',
      discard: 'Discard',
      keepGoing: 'Keep going',
      suggested: 'suggested by the step',
    });
    expect(state.step).toEqual({
      kind: 'choice',
      id: 'who',
      label: 'Who',
      question: 'Who is Bob?',
      hint: 'The scenario presents Bob first, in a Given of its own.',
      sections: [
        {
          options: [
            { id: 'customer', label: 'customer', description: 'human', intention: 'actorHuman', tags: [] },
            { id: 'support agent', label: 'support agent', description: 'human', intention: 'actorHuman', tags: [] },
            { id: 'visitor', label: 'visitor', description: 'anonymous', intention: 'actorAnonymous', tags: [] },
            { id: 'internal service', label: 'internal service', description: 'service', intention: 'actorService', tags: [] },
          ],
        },
      ],
      pinned: [],
      filters: [],
    });
  });

  it('offers only the type a placeholder of the step demands', async () => {
    const state = await start(CLOSE_ACCOUNT, GIVEN_BEFORE_BOB, 3);

    expect(state.step?.kind === 'choice' && state.step.sections.flatMap((section) => section.options.map((option) => option.id))).toEqual(['customer']);
  });

  it('recalls the answer and says what finishing writes, with the phrase the project presents an actor with', async () => {
    const state = await answer(await start(CLOSE_ACCOUNT, UNPRESENTED_BOB, 3), 'internal service');

    expect(state.step).toBeUndefined();
    expect(state.recap).toEqual({ lines: [{ text: 'Present Bob as internal service', index: 0 }] });
    expect(state.summary).toEqual(['The scenario first presents Bob: "Given Bob is a internal service".']);
    expect(state.finished).toBe(true);
  });

  it('writes the presentation above the first step of the scenario', async () => {
    const result = await finish(await answer(await start(CLOSE_ACCOUNT, UNPRESENTED_BOB, 3), 'customer'));

    expect(result).toEqual({
      edit: { changes: { [CLOSE_ACCOUNT]: [insertion(3, '    Given Bob is a customer\n')] } },
      reveal: { uri: CLOSE_ACCOUNT, range: { start: { line: 3, character: 4 }, end: { line: 3, character: 4 } } },
    });
  });

  it('turns the Given it now precedes into an And', async () => {
    const result = await finish(await answer(await start(CLOSE_ACCOUNT, GIVEN_BEFORE_BOB, 4), 'customer'));

    expect(result.edit).toEqual({
      changes: {
        [CLOSE_ACCOUNT]: [insertion(3, '    Given Bob is a customer\n'), { range: { start: { line: 3, character: 4 }, end: { line: 3, character: 9 } }, newText: 'And' }],
      },
    });
  });

  it('goes back to the question, and to an answer of the recap', async () => {
    const answered = await answer(await start(CLOSE_ACCOUNT, UNPRESENTED_BOB, 3), 'customer');

    const back = await move(answered, { kind: 'back' });
    const gone = await move(answered, { kind: 'goto', index: 0 });
    const changed = await answer(gone, 'support agent');

    expect([back.step?.id, back.recap.lines]).toEqual(['who', []]);
    expect([gone.step?.id, gone.finished]).toEqual(['who', false]);
    expect(changed.recap.lines).toEqual([{ text: 'Present Bob as support agent', index: 0 }]);
  });

  it('has nothing to present when the Background presents every name of the step', async () => {
    const state = await start(CLOSE_ACCOUNT, BACKGROUND_WITH_BOB, 6);

    expect(state.step).toEqual({ kind: 'blocked', id: 'who', label: 'Who', question: 'Nothing to present', hint: 'Every name this step uses is presented by a step before it.' });
    expect(state.finished).toBe(false);
  });

  it('refuses a session it does not know', async () => {
    await expect(session.request('semanticCucumber/wizard/move', { session: 'unknown', move: { kind: 'back' } })).rejects.toThrow('No assistant is open under this session');
  });
});

describe('presenting a name in a project that presents no actor', () => {
  let project: string;
  let bare: LspSession;

  beforeAll(async () => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-presentation-'));
    fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
    fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
    fs.rmSync(path.join(project, 'test/integration/steps/actor.steps.ts'));
    bare = await openSession(project);
  });

  afterAll(async () => {
    await bare.shutdown();
    fs.rmSync(project, { recursive: true, force: true });
  });

  it('says a Given.Actor is to declare first', async () => {
    const uri = uriOf(path.join(project, 'test/integration/features/accounts/close-account.feature'));
    bare.open(uri, UNPRESENTED_BOB);
    const state = await bare.request<WizardState>('semanticCucumber/wizard/start', atLine(uri, 3));

    expect(state.step).toEqual({
      kind: 'blocked',
      id: 'who',
      label: 'Who',
      question: 'No step presents an actor',
      hint: 'Declare a Given.Actor first, such as Given.Actor(\'{actorName} is a {actorType}\', …).',
    });
  });
});

describe('presenting a name, in French', () => {
  let french: LspSession;

  beforeAll(async () => {
    french = await openSession(CUSTOMERS, 'fr');
  });

  afterAll(async () => {
    await french.shutdown();
  });

  it('asks and recalls in the language of the editor', async () => {
    french.open(CLOSE_ACCOUNT, UNPRESENTED_BOB);
    const asked = await french.request<WizardState>('semanticCucumber/wizard/start', atLine(CLOSE_ACCOUNT, 3));
    const answered = await french.request<WizardState>('semanticCucumber/wizard/move', { session: asked.session, move: { kind: 'answer', step: 'who', value: 'customer' } });

    expect([asked.title, asked.step?.label, asked.step?.question]).toEqual(['Présenter un acteur', 'Qui', 'Qui est Bob ?']);
    expect(answered.recap.lines).toEqual([{ text: 'Présenter Bob comme customer', index: 0 }]);
    expect(answered.summary).toEqual(["Le scénario présente d'abord Bob : « Given Bob is a customer »."]);
  });
});
