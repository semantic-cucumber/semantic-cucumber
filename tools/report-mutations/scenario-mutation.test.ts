import { describe, expect, it } from 'vitest';

import { MutationError, mutateInPlace, mutateIntoPair } from './scenario-mutation';

const feature = `@accounts
Feature: Delete an account

  A customer may delete their account.

  Background:
    Given Alice is a customer
    And Alice has an account

  @nominal
  Scenario: A customer deletes the account
    When Alice deletes the account
    Then Alice receives 204
    And the account of Alice is anonymized
    And the addresses of Alice are removed

  Scenario: A visitor cannot delete an account
    When the visitor deletes the account
    Then the visitor receives 401
`;

describe('a scenario mutated next to its control', () => {
  it('keeps the header and the background, then the scenario as written and the mutant, each renamed', () => {
    const { text, controlName, mutantName } = mutateIntoPair(feature, 'A customer deletes the account', [], 'm1');

    expect(controlName).toBe('A customer deletes the account [control m1]');
    expect(mutantName).toBe('A customer deletes the account [mutant m1]');
    expect(text).toBe(`@accounts
Feature: Delete an account

  A customer may delete their account.

  Background:
    Given Alice is a customer
    And Alice has an account

  @nominal
  Scenario: A customer deletes the account [control m1]
    When Alice deletes the account
    Then Alice receives 204
    And the account of Alice is anonymized
    And the addresses of Alice are removed

  @nominal
  Scenario: A customer deletes the account [mutant m1]
    When Alice deletes the account
    Then Alice receives 204
    And the account of Alice is anonymized
    And the addresses of Alice are removed
`);
  });

  it('removes a step named with or without its keyword', () => {
    const withKeyword = mutateIntoPair(feature, 'A customer deletes the account', [{ kind: 'without', step: 'And the addresses of Alice are removed' }], 'm1');
    const withoutKeyword = mutateIntoPair(feature, 'A customer deletes the account', [{ kind: 'without', step: 'the addresses of Alice are removed' }], 'm1');

    expect(mutantOf(withKeyword.text)).not.toContain('the addresses of Alice are removed');
    expect(withoutKeyword.text).toBe(withKeyword.text);
  });

  it('gives the keyword of a removed step to the And that followed it, so that it stays an outcome', () => {
    const { text } = mutateIntoPair(feature, 'A customer deletes the account', [{ kind: 'without', step: 'Then Alice receives 204' }], 'm1');

    expect(mutantOf(text)).toContain('    When Alice deletes the account\n    Then the account of Alice is anonymized\n    And the addresses');
  });

  it('adds a step after the setup by default, or after the step named', () => {
    const scenario = 'A customer deletes the account';
    const atSetup = mutateIntoPair(feature, scenario, [{ kind: 'adding', step: 'Given the carrier accepts a cancellation' }], 'm1');
    const after = mutateIntoPair(feature, scenario, [{ kind: 'adding', step: 'And nothing else happens', after: 'Then Alice receives 204' }], 'm1');

    expect(mutantOf(atSetup.text)).toContain('[mutant m1]\n    Given the carrier accepts a cancellation\n    When Alice deletes');
    expect(mutantOf(after.text)).toContain('    Then Alice receives 204\n    And nothing else happens\n');
  });

  it('replaces a step by another, at the same indentation', () => {
    const { text } = mutateIntoPair(feature, 'A visitor cannot delete an account', [{ kind: 'replacing', step: 'Then the visitor receives 401', by: 'Then the visitor receives 403' }], 'm2');

    expect(mutantOf(text)).toContain('    Then the visitor receives 403');
    expect(mutantOf(text)).not.toContain('401');
  });

  it('refuses a step the scenario does not have, and lists the steps it has', () => {
    const mutating = () => mutateIntoPair(feature, 'A visitor cannot delete an account', [{ kind: 'without', step: 'Then nothing' }], 'm1');

    expect(mutating).toThrow(MutationError);
    expect(mutating).toThrow(/has no step "Then nothing"[\s\S]*Then the visitor receives 401/);
  });

  it('refuses a step to write without its keyword', () => {
    expect(() => mutateIntoPair(feature, 'A visitor cannot delete an account', [{ kind: 'adding', step: 'the carrier answers' }], 'm1')).toThrow(/starts with its keyword/);
  });

  it('refuses an unknown scenario, and lists those of the feature', () => {
    expect(() => mutateIntoPair(feature, 'Nobody', [], 'm1')).toThrow(/No scenario named "Nobody"[\s\S]*A visitor cannot delete an account/);
  });

  it('refuses a scenario outline', () => {
    const outline = `Feature: F\n\n  Scenario Outline: O\n    Given <x>\n\n    Examples:\n      | x |\n      | a |\n`;

    expect(() => mutateIntoPair(outline, 'O', [], 'm1')).toThrow(/Scenario Outline/);
  });
});

describe('a scenario mutated in place', () => {
  it('changes that scenario only, and leaves the rest of the file as it was', () => {
    const { text, mutantName } = mutateInPlace(feature, 'A customer deletes the account', [{ kind: 'without', step: 'And the account of Alice is anonymized' }], 'm3');

    expect(mutantName).toBe('A customer deletes the account [mutant m3]');
    expect(text).toBe(
      feature
        .replace('Scenario: A customer deletes the account', 'Scenario: A customer deletes the account [mutant m3]')
        .replace('    And the account of Alice is anonymized\n', ''),
    );
  });
});

function mutantOf(text: string): string {
  return text.slice(text.indexOf('[mutant'));
}
