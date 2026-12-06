import { describe, expect, it } from 'vitest';
import { writePhrase } from '../../../../src/entry-points/lsp/workspace/phrase-writing';

describe('writing the step a phrase reads', () => {
  it('puts the values in the placeholders, in order', () => {
    expect(writePhrase('{actorName} is a {actorType}', ['Bob', 'customer'])).toBe('Bob is a customer');
  });

  it('leaves the optional text out', () => {
    expect(writePhrase('(the ){actor} deletes the account(s)', ['visitor'])).toBe('visitor deletes the account');
  });

  it('takes the first of each alternative', () => {
    expect(writePhrase('{actorName} is a/an {actorType}', ['Bob', 'customer'])).toBe('Bob is a customer');
  });

  it('writes an escaped character as itself', () => {
    expect(writePhrase('{actor} pays \\(by card\\)', ['Bob'])).toBe('Bob pays (by card)');
  });
});
