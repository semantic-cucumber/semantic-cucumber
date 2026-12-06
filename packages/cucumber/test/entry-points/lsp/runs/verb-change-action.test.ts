import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { verbChangeActions } from '../../../../src/entry-points/lsp/runs/verb-change-action';

const translate = createTranslator(CATALOGS.en, 'en');
const URI = 'file:///project/steps/cart.steps.ts';
const DEFINITION = "Then.Fact('the browser keeps the lamp in the cart').holdsIn(shopStorage.keys.cart, (lines) => lines);\n";
const range = { start: { line: 3, character: 9 }, end: { line: 3, character: 40 } };
const finding = { code: 'writeReadAsState', range, data: { uri: URI, check: { phrase: 'the browser keeps the lamp in the cart', verb: 'holdsIn', observes: 'shopStorage.keys.cart' }, verb: 'changedIn' } };
const whole = { start: { line: 0, character: 0 }, end: { line: 1, character: 0 } };

describe('the quick fix of a write a Then only reads as it stands', () => {
  it('changes the verb of the check in its definition, and says so', () => {
    const [action, ...others] = verbChangeActions([finding], () => DEFINITION, translate);

    expect(others).toEqual([]);
    expect(action).toEqual({
      title: 'Check the write: change .holdsIn to .changedIn',
      kind: 'quickfix',
      edit: { changes: { [URI]: [{ range: whole, newText: DEFINITION.replace('.holdsIn(', '.changedIn(') }] } },
    });
  });

  it('is not offered for a finding that carries no change of verb', () => {
    expect(verbChangeActions([{ code: 'writeReadAsState', range }], () => DEFINITION, translate)).toEqual([]);
  });

  // The definition may have been written anew since the run: nothing is written where the check is not found again.
  it('is not offered once the definition no longer reads the place that way', () => {
    expect(verbChangeActions([finding], () => DEFINITION.replace('.holdsIn(', '.changedIn('), translate)).toEqual([]);
    expect(verbChangeActions([finding], () => undefined, translate)).toEqual([]);
  });

  it('answers no other diagnostic', () => {
    expect(verbChangeActions([{ ...finding, code: 'plain' }], () => DEFINITION, translate)).toEqual([]);
  });
});
