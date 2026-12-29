import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const LEFT_STEPS = 'test/integration/steps/left.steps.ts';

const DEFINITIONS = `import { Given } from '@semantic-cucumber/cucumber';
import { customersDb } from '../semantics/domains/accounts/views/customers.db';
import { mailer } from '../semantics/systems/mailer';

Given.Fact('{customer} has a third address {addressId:string} in {city:string}').applyIn(customersDb, (customersDb, { customer, addressId, city }) =>
  customersDb.tables.addresses.insert({}),
);

Given.Fact('the mailer accepts the mail').applyIn(mailer.send, (send) => send.succeedsWith(200, {}));

Then.Result('the {actor} sees the addresses').of([], (result) => {});
`;

let project: string;
let session: LspSession;
let steps: string;

const at = (line: number, character: number): WizardStart => ({ kind: 'content', at: { uri: steps, range: { start: { line, character }, end: { line, character } } } });
const start = (line: number, character: number) => session.request<WizardState>('semanticCucumber/wizard/start', at(line, character));
const answer = (state: WizardState, value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step: 'content', value } });
const check = (state: WizardState, value: string) => session.request<{ ok: boolean; message?: string }>('semanticCucumber/wizard/check', { session: state.session, step: 'content', value });

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-content-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.writeFileSync(path.join(project, LEFT_STEPS), DEFINITIONS);
  steps = uriOf(path.join(project, LEFT_STEPS));
  session = await openSession(project);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('writing a row a definition left empty', () => {
  it('asks for the row as code, the values of the phrase offered to insert', async () => {
    const state = await start(5, 39);

    expect(state).toMatchObject({ title: 'Write what is left', subject: 'Given {customer} has a third address {addressId:string} in {city:string}', recap: { lines: [] }, finished: false });
    expect(state.step).toEqual({
      kind: 'text',
      id: 'content',
      label: 'Row',
      question: 'Which row does addresses get?',
      hint: 'The row, as properties: a list for several.',
      example: "{ id: 'r-1', name: 'Ada' }",
      value: '',
      chips: [
        {
          label: 'Phrase',
          chips: [
            { label: 'customer', title: 'The value the step gives: customer' },
            { label: 'addressId', title: 'The value the step gives: addressId' },
            { label: 'city', title: 'The value the step gives: city' },
          ],
        },
      ],
      multiline: true,
    });
  });

  it('takes only an object or a list, and requires one', async () => {
    const state = await start(5, 39);

    expect(await check(state, '  ')).toEqual({ ok: false, message: 'Required' });
    expect(await check(state, 'addressId')).toEqual({ ok: false, message: "An object or a list: { id: 'r-1' }" });
    expect(await check(state, '{ id: addressId }')).toEqual({ ok: true });
  });

  it('recalls the row and says where it is written', async () => {
    const state = await answer(await start(5, 39), '{ id: addressId, city }');

    expect(state.recap.lines).toEqual([{ text: 'With the row { id: addressId, city }', index: 0 }]);
    expect(state.summary).toEqual([`The row of customersDb.tables.addresses is written in ${LEFT_STEPS}.`]);
    expect(state.finished).toBe(true);
  });

  it('writes the row in place of the empty braces, its lines indented as the line it goes on', async () => {
    const state = await answer(await start(5, 39), '{\n  id: addressId,\n  city,\n}');
    const result = await session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

    expect(result).toEqual({
      edit: { changes: { [steps]: [{ range: { start: { line: 5, character: 38 }, end: { line: 5, character: 40 } }, newText: '{\n    id: addressId,\n    city,\n  }' }] } },
      reveal: { uri: steps, range: { start: { line: 5, character: 38 }, end: { line: 5, character: 38 } } },
    });
  });
});

describe('writing an answer a definition left empty', () => {
  it('asks what the API answers', async () => {
    const state = await start(8, 97);

    expect(state.step).toMatchObject({ kind: 'text', id: 'content', label: 'Answer', question: 'What does mailer.send answer?', hint: 'The body it answers, as the code writes it: an object, a list.' });
    expect(state.step?.kind === 'text' && state.step.chips).toEqual([]);
  });

  it('recalls the answer', async () => {
    const state = await answer(await start(8, 97), '{ accepted: true }');

    expect(state.recap.lines).toEqual([{ text: 'Answering { accepted: true }', index: 0 }]);
    expect(state.summary).toEqual([`What mailer.send answers is written in ${LEFT_STEPS}.`]);
  });
});

describe('starting where nothing is left to write', () => {
  it('refuses to start', async () => {
    await expect(start(4, 0)).rejects.toThrow('Nothing is left to write here');
  });

  it('refuses to start on the use case a Result has yet to name, written in place', async () => {
    await expect(start(10, 50)).rejects.toThrow('Nothing is left to write here');
  });
});
