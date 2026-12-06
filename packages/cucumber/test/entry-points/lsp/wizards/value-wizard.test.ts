import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WizardResult, WizardStart, WizardState } from '../../../../src/entry-points/lsp/protocol';
import { CUSTOMERS, openSession, uriOf, type LspSession } from '../lsp-session';

const VALUES_STEPS = 'test/integration/steps/values.steps.ts';
const VALUES_FEATURE = 'test/integration/features/accounts/values.feature';

const DEFINITIONS = `import { Given } from '@semantic-cucumber/cucumber';
import { customersDb } from '../semantics/domains/accounts/views/customers.db';

Given.Fact('an address in {value:string} kept for {value2:int} days').applyIn(customersDb, (customersDb, { value, value2 }) =>
  customersDb.tables.addresses.insert({ city: value, days: value2 }),
);

Given.Fact('an address kept for {value:int} days').applyIn(customersDb, (customersDb, { value }) => customersDb.tables.addresses.insert({}));

Given.Fact('an address in {value:string} for audits').applyIn(customersDb, (customersDb, { value }) => customersDb.tables.addresses.insert({}));
`;

const FEATURE = `Feature: Kept addresses

  Scenario: An address is kept
    Given an address in "Lyon" kept for 3 days

  Scenario: Another address is kept
    Given an address in "Paris" kept for 12 days

  Scenario: An address kept for days
    Given an address kept for 3 days
    And an address kept for 12 days

  Scenario: An address for audits
    Given an address in "Lyon" for audits

  Scenario: Another address for audits
    Given an address in "Lyon" for audits
`;

interface TextEdit {
  readonly range: { readonly start: { line: number; character: number }; readonly end: { line: number; character: number } };
  readonly newText: string;
}

let project: string;
let session: LspSession;
let steps: string;

const CITY = { line: 3, character: DEFINITIONS.split('\n')[3]!.indexOf('{value:string}') + 3 };
const DAYS = { line: 3, character: DEFINITIONS.split('\n')[3]!.indexOf('{value2:int}') + 3 };
const KEPT = { line: 7, start: DEFINITIONS.split('\n')[7]!.indexOf('{value:int}') };
const KEPT_PIECE = { start: { line: 7, character: KEPT.start }, end: { line: 7, character: KEPT.start + '{value:int} days'.length } };
const AUDITED = { line: 9, character: DEFINITIONS.split('\n')[9]!.indexOf('{value:string}') + 2 };
const codeActions = (range: { start: { line: number; character: number }; end: { line: number; character: number } }) =>
  session.request<{ title: string; command?: { arguments: unknown[] }; edit?: { changes: Record<string, TextEdit[]> } }[]>('textDocument/codeAction', { textDocument: { uri: steps }, range, context: { diagnostics: [] } });
const at = (position: { line: number; character: number }): WizardStart => ({ kind: 'value', at: { uri: steps, range: { start: position, end: position } } });
const start = (position: { line: number; character: number }) => session.request<WizardState>('semanticCucumber/wizard/start', at(position));
const answer = (state: WizardState, step: string, value: string) => session.request<WizardState>('semanticCucumber/wizard/move', { session: state.session, move: { kind: 'answer', step, value } });
const check = (state: WizardState, step: string, value: string) => session.request<{ ok: boolean; message?: string }>('semanticCucumber/wizard/check', { session: state.session, step, value });
const finish = (state: WizardState) => session.request<WizardResult>('semanticCucumber/wizard/finish', { session: state.session });

function applied(text: string, edits: readonly TextEdit[]): string {
  const offsetOf = ({ line, character }: { line: number; character: number }) => text.split('\n').slice(0, line).reduce((offset, written) => offset + written.length + 1, 0) + character;
  return [...edits].sort((left, right) => offsetOf(right.range.start) - offsetOf(left.range.start)).reduce((result, edit) => result.slice(0, offsetOf(edit.range.start)) + edit.newText + result.slice(offsetOf(edit.range.end)), text);
}

beforeAll(async () => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-value-'));
  fs.cpSync(path.join(CUSTOMERS, 'test/integration'), path.join(project, 'test/integration'), { recursive: true });
  fs.copyFileSync(path.join(CUSTOMERS, 'semantic-cucumber.json'), path.join(project, 'semantic-cucumber.json'));
  fs.writeFileSync(path.join(project, VALUES_STEPS), DEFINITIONS);
  fs.writeFileSync(path.join(project, VALUES_FEATURE), FEATURE);
  steps = uriOf(path.join(project, VALUES_STEPS));
  session = await openSession(project);
  session.open(steps, DEFINITIONS);
});

afterAll(async () => {
  await session.shutdown();
  fs.rmSync(project, { recursive: true, force: true });
});

describe('naming and typing a value of the phrase a definition is written with', () => {
  it('is offered wherever the cursor stands in a value of a phrase', async () => {
    const actions = await session.request<{ title: string; command: { arguments: unknown[] } }[]>('textDocument/codeAction', {
      textDocument: { uri: steps },
      range: { start: CITY, end: CITY },
      context: { diagnostics: [] },
    });
    const elsewhere = await session.request<unknown[]>('textDocument/codeAction', {
      textDocument: { uri: steps },
      range: { start: { line: 4, character: 4 }, end: { line: 4, character: 4 } },
      context: { diagnostics: [] },
    });

    expect(actions).toContainEqual(expect.objectContaining({ title: 'Name and type this value…', command: expect.objectContaining({ arguments: [at(CITY)] }) }));
    expect(elsewhere).toEqual([]);
  });

  it('marks a value the assistant named without knowing what it means, as information', async () => {
    const diagnostics = (await session.diagnostics(steps, (published) => published.length > 0)).filter(({ range }) => range.start.line === 3);

    expect(diagnostics.map(({ severity, message, range }) => ({ severity, message, character: range.start.character }))).toEqual([
      { severity: 3, message: 'Name this value after what it means.', character: CITY.character - 3 },
      { severity: 3, message: 'Name this value after what it means.', character: DAYS.character - 3 },
    ]);
  });

  it('asks its name, then its type among those that read it in every step the definition reads', async () => {
    const named = await start(CITY);
    const typed = await answer(named, 'name', 'city');
    const days = await answer(await start(DAYS), 'name', 'days');
    const offered = (state: WizardState) => (state.step?.kind === 'choice' ? state.step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);

    expect(named.step).toMatchObject({ kind: 'text', id: 'name', question: 'What does "Lyon" stand for?', value: '' });
    expect(await check(named, 'name', 'value2')).toEqual({ ok: false, message: 'The phrase already names a value value2.' });
    expect(await check(named, 'name', '2nd')).toEqual({ ok: false, message: 'A name of the callback: letters, digits and _, not starting with a digit.' });
    expect(typed.step).toMatchObject({ kind: 'choice', id: 'type', question: 'What is city?' });
    expect(offered(typed)).toContain('string');
    expect(offered(typed)).not.toContain('int');
    expect(offered(days)).toContain('int');
    expect(offered(days)).not.toContain('string');
  });

  it('previews the definition renamed, and writes the phrase and the callback together', async () => {
    const state = await answer(await answer(await start(CITY), 'name', 'city'), 'type', 'string');
    const result = await finish(state);
    const written = applied(DEFINITIONS, (result.edit as { changes: Record<string, TextEdit[]> }).changes[steps] ?? []);

    expect(state.preview?.code).toContain("Given.Fact('an address in {city:string} kept for {value2:int} days')");
    expect(state.files?.map((file) => file.why)).toEqual(['Names city the value "Lyon" of the phrase.']);
    expect(written).toBe(DEFINITIONS.replace('{value:string}', '{city:string}').replace('{ value, value2 }', '{ city, value2 }').replace('city: value,', 'city: city,'));
  });
});

describe('a piece of the phrase made a value, and a value given back to the text', () => {
  it('offers to make a value of a piece of the phrase, never of a piece cutting a value', async () => {
    const piece = await codeActions(KEPT_PIECE);
    const cutting = await codeActions({ start: { line: 7, character: KEPT.start + 3 }, end: KEPT_PIECE.end });

    expect(piece).toContainEqual(expect.objectContaining({ title: 'Make it a value of the step…', command: expect.objectContaining({ arguments: [{ kind: 'value', at: { uri: steps, range: KEPT_PIECE } }] }) }));
    expect(cutting.map((action) => action.title)).not.toContain('Make it a value of the step…');
  });

  it('asks what the piece stands for, as the steps write it, then a type that reads it in every step', async () => {
    const state = await session.request<WizardState>('semanticCucumber/wizard/start', { kind: 'value', at: { uri: steps, range: KEPT_PIECE } });
    const typed = await answer(state, 'name', 'keptFor');
    const options = typed.step?.kind === 'choice' ? typed.step.sections.flatMap((section) => section.options.map((option) => option.id)) : [];
    const written = applied(DEFINITIONS, ((await finish(await answer(typed, 'type', 'duration'))).edit as { changes: Record<string, TextEdit[]> }).changes[steps] ?? []);

    expect(state.step).toMatchObject({ id: 'name', question: 'What does "3 days" stand for?' });
    expect(options).toContain('duration');
    expect(options).not.toContain('int');
    expect(written).toContain("Given.Fact('an address kept for {keptFor:duration}').applyIn(customersDb, (customersDb, { keptFor }) =>");
  });

  it('gives a value back to the text only when every step writes the same there, quotes included', async () => {
    const audited = await codeActions({ start: AUDITED, end: AUDITED });
    const city = await codeActions({ start: CITY, end: CITY });
    const back = audited.find((action) => action.title === 'Turn it back into text');

    expect(applied(DEFINITIONS, back?.edit?.changes[steps] ?? [])).toContain(`Given.Fact('an address in "Lyon" for audits').applyIn(customersDb, (customersDb) =>`);
    expect(city.map((action) => action.title)).not.toContain('Turn it back into text');
  });
});

describe('renaming a value of a phrase with the editor', () => {
  it('takes the name written in the phrase, and leaves any other place to the language server', async () => {
    const prepared = await session.request('textDocument/prepareRename', { textDocument: { uri: steps }, position: CITY });
    const elsewhere = await session.request('textDocument/prepareRename', { textDocument: { uri: steps }, position: { line: 4, character: 4 } });
    const name = DEFINITIONS.split('\n')[3]!.indexOf('{value:string}') + 1;

    expect(prepared).toEqual({ range: { start: { line: 3, character: name }, end: { line: 3, character: name + 'value'.length } }, placeholder: 'value' });
    expect(elsewhere).toBeNull();
  });

  it('renames the value in the phrase and in the code of its definition together', async () => {
    const renamed = await session.request<{ changes: Record<string, TextEdit[]> }>('textDocument/rename', { textDocument: { uri: steps }, position: CITY, newName: 'city' });

    expect(applied(DEFINITIONS, renamed.changes[steps] ?? [])).toBe(DEFINITIONS.replace('{value:string}', '{city:string}').replace('{ value, value2 }', '{ city, value2 }').replace('city: value,', 'city: city,'));
  });

  it('refuses a name the phrase already gives another value', async () => {
    await expect(session.request('textDocument/rename', { textDocument: { uri: steps }, position: CITY, newName: 'value2' })).rejects.toThrow('The phrase already names a value value2.');
  });
});
