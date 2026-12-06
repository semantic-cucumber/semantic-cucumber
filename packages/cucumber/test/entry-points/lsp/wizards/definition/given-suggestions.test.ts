import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { ChoiceStep, WizardOption } from '../../../../../src/entry-points/lsp/protocol';
import { FEATURES, fixtureProject, SOURCES } from '../../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const { root, project } = fixtureProject(SOURCES, FEATURES);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

/** The first question of a Given, as the assistant asks it on the step. */
function intentsOf(stepText: string): ChoiceStep {
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given ${stepText}\n`, line: 3 };
  const step = definitionWizard(project, { keyword: 'Given', stepText, introduced: new Map(), withDocString: false, feature }, translate).walk([]).current;
  if (step?.kind !== 'choice') throw new Error(`no choice asked on « ${stepText} »`);
  return step;
}

const suggested = (step: ChoiceStep): readonly WizardOption[] => (step.sections[0]?.label === 'Suggested by the step' ? step.sections[0].options : []);
const suggestedIds = (stepText: string) => suggested(intentsOf(stepText)).map((option) => option.id);
const optionOf = (step: ChoiceStep, id: string) => step.sections.flatMap((section) => section.options).find((option) => option.id === id);

describe('what a Given suggests the author wants to do', () => {
  it('reads a step in the first person that says the actor is signed in, an identity after "as" included', () => {
    expect(suggestedIds('I am signed in as "alice@shop.test"')[0]).toBe('signedIn');
    expect(suggestedIds('I am signed in as "alice@shop.test"')).not.toContain('actorRole');
    expect(suggestedIds('I am logged in')[0]).toBe('signedIn');
  });

  it('reads roles in "signed in as" a role, and in the first person', () => {
    expect(suggestedIds('the customer is signed in as a merchandiser')[0]).toBe('actorRole');
    expect(suggestedIds('I am allowed to refund')[0]).toBe('actorRole');
  });

  it('never reads a clue in a quoted value', () => {
    expect(suggestedIds('the token "expired-token-1" is kept')).not.toContain('invalidCredentials');
  });

  it('reads that an API does not know what the step names', () => {
    expect(suggestedIds('customers does not know the user')[0]).toBe('unknown');
  });

  it('never reads a negation alone as an API that does not know: it says nothing of what is not done', () => {
    expect(suggestedIds('the customer does not have a cart')).not.toContain('unknown');
    expect(suggestedIds("accounts don't deliver")[0]).not.toBe('unknown');
    expect(suggestedIds('the customer knows no address')).not.toContain('unknown');
  });

  it('suggests adding data when the step says a table of the project holds it', () => {
    expect(suggestedIds('the order table holds the order "o-1"')[0]).toBe('data');
  });

  it('suggests setting up another system when the step names it', () => {
    expect(suggestedIds('the live orders show nothing yet')[0]).toBe('otherState');
  });
});

describe('the answer the first question starts on', () => {
  it('is the first suggestion, when the step says what it does', () => {
    expect(intentsOf('customers is unavailable').startsUnchosen).toBeUndefined();
  });

  it('is none when the step only names a table, which says where the data goes, never whether a scope matters', () => {
    const step = intentsOf('an order for Alice');

    expect(suggested(step)[0]?.id).toBe('data');
    expect(step.startsUnchosen).toBe(true);
  });

  it('is none when the step suggests both adding data and a resource in a scope', () => {
    const step = intentsOf('the order table holds an order for another account');

    expect(suggested(step).map((option) => option.id)).toEqual(expect.arrayContaining(['data', 'resource']));
    expect(step.startsUnchosen).toBe(true);
  });

  it('is none when two suggestions are as likely', () => {
    expect(intentsOf('customers refuses and is unavailable').startsUnchosen).toBe(true);
  });
});

describe('why a Given suggests what it does', () => {
  it('quotes the words of the step that raised the suggestion', () => {
    expect(optionOf(intentsOf('the profiles API is unavailable'), 'apiDown')?.detail).toBe('Suggested because the step says “unavailable” and names customers');
  });

  it('names the part of the system the step names, as the code writes it', () => {
    expect(optionOf(intentsOf('an order for Alice'), 'data')?.detail).toBe('Suggested because the step names orderDb.tables.order');
  });

  it('names an API under one suggestion only, the one its words single out', () => {
    const step = intentsOf('customers is unavailable');

    expect(['mock', 'apiError', 'unknown'].map((id) => optionOf(step, id)?.detail)).toEqual([undefined, undefined, undefined]);
  });

  it('says nothing of a bare word, which explains nothing', () => {
    const step = intentsOf('Alice has a cart');

    expect(suggested(step).map((option) => option.id)).toContain('entity');
    expect(optionOf(step, 'entity')?.detail).toBeUndefined();
  });
});
