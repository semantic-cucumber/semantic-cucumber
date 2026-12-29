import { describe, expect, it } from 'vitest';
import { EXPECTED_RULE, expectedRuleHeldBy, isExpectedRule } from '../../src/core/expected-rule';

const words = { written: 'ValueIs.present()', nature: 'a constraint of a Then', mockLimit: 'never by a constraint of ValueIs', verifiedInThen: 'it', carriesWrittenValues: false };
const rule = { [EXPECTED_RULE]: words };

describe('a rule a Then expects in place of a value', () => {
  it('is told by its mark alone, whatever else it is', () => {
    expect([isExpectedRule(rule), isExpectedRule({ written: 'ValueIs.present()' }), isExpectedRule(new Date(0)), isExpectedRule(null)]).toEqual([true, false, false, false]);
  });

  it('is found at any depth of a value, with the words it was written with', () => {
    expect(expectedRuleHeldBy({ order: { lines: [{ sku: 'MUG-01' }, { quantity: rule }] } })).toEqual(words);
    expect(expectedRuleHeldBy({ order: { placedAt: new Date(0), sku: 'MUG-01' } })).toBeUndefined();
  });
});
