import { describe, expect, it } from 'vitest';
import { ParameterType, ParameterTypeRegistry, RegularExpression } from '@cucumber/cucumber-expressions';
import { compilePhrase, parsePhrase, PhraseError, unknownSlots, withoutCaptureGroups, type SlotPatterns } from '../../../src/vocabulary/steps/phrase';

const patterns: SlotPatterns = (name) =>
  ({
    int: ['-?\\d+', '\\d+'],
    word: ['[^\\s]+'],
    string: ['"([^"\\\\]*(\\\\.[^"\\\\]*)*)"', "'([^'\\\\]*(\\\\.[^'\\\\]*)*)'"],
    text: ['.*'],
    customer: ['customer', '[A-Z][A-Za-z0-9_-]*'],
  })[name];

/** The values Cucumber hands to the step's code, through a registry holding a suite's types. */
function capturedBy(regexp: RegExp, text: string, registry = new ParameterTypeRegistry()): unknown[] | undefined {
  return new RegularExpression(regexp, registry).match(text)?.map((argument) => argument.getValue(null));
}

describe('parsePhrase', () => {
  it('reads the name and type of each placeholder, in order', () => {
    const phrase = parsePhrase('{inviter:customer} invites {count:int} {account:(mine|another one)} people');

    expect(phrase.slots.map(({ name, type }) => ({ name, type }))).toEqual([
      { name: 'inviter', type: { kind: 'named', name: 'customer' } },
      { name: 'count', type: { kind: 'named', name: 'int' } },
      { name: 'account', type: { kind: 'choice', options: ['mine', 'another one'] } },
    ]);
  });

  it('takes {name} as shorthand for {name:name}', () => {
    expect(parsePhrase('the {customer} leaves').slots[0]?.type).toEqual({ kind: 'named', name: 'customer' });
  });

  it('accepts a type with spaces after the name', () => {
    expect(parsePhrase('the {buyer:guest customer} leaves').slots[0]?.type).toEqual({ kind: 'named', name: 'guest customer' });
  });

  it('refuses {}: a placeholder without a name', () => {
    expect(() => parsePhrase('opens {}')).toThrow(PhraseError);
  });

  it('refuses a duplicate name, suggesting a name for each', () => {
    expect(() => parsePhrase('{int} of {int}')).toThrow(/two placeholders are named "int".*\{done:int\} of \{total:int\}/);
  });

  it('refuses a name that is not an identifier', () => {
    expect(() => parsePhrase('the {guest customer} leaves')).toThrow(/not a valid name.*\{buyer:guest customer\}/);
  });

  it('refuses the names reserved for the attachment', () => {
    expect(() => parsePhrase('a {table:word}')).toThrow(/reserved/);
    expect(() => parsePhrase('a {docString:text}')).toThrow(/reserved/);
  });

  it('refuses an empty type and an unclosed choice', () => {
    expect(() => parsePhrase('a {id:}')).toThrow(/no type after/);
    expect(() => parsePhrase('a {id:(a|b}')).toThrow(PhraseError);
    expect(() => parsePhrase('a {id:(a||b)}')).toThrow(/empty option/);
  });

  it('refuses at parse time an expression Cucumber would refuse', () => {
    expect(() => parsePhrase('the categor(y/ies) of {who:customer}')).toThrow(/alternation can not be used inside an optional/);
  });

  it('keeps Cucumber escapes: an escaped brace is not a placeholder', () => {
    expect(parsePhrase('a \\{literal\\} {id:word}').slots.map((slot) => slot.name)).toEqual(['id']);
  });
});

describe('unknownSlots', () => {
  it('names the placeholders no type is named after', () => {
    const phrase = parsePhrase('{customer} opens warehouse {warehouseId} after {delay:integer}');

    expect(unknownSlots(phrase, patterns).map((slot) => slot.written)).toEqual(['{warehouseId}', '{delay:integer}']);
  });

  it('does not count a choice, which has no type', () => {
    expect(unknownSlots(parsePhrase('{account:(mine|another)}'), patterns)).toEqual([]);
  });
});

describe('compilePhrase', () => {
  it('matches the phrase with Cucumber optional text and alternatives', () => {
    const regexp = compilePhrase(parsePhrase('{who:customer} order(s) {count:int} item(s) and is/are happy'), patterns);

    expect(capturedBy(regexp, 'customer orders 3 items and are happy')).toEqual(['customer', '3']);
    expect(capturedBy(regexp, 'Bob order 1 item and is happy')).toEqual(['Bob', '1']);
  });

  it('returns the raw text of a quoted string: the library resolves it, not Cucumber', () => {
    const regexp = compilePhrase(parsePhrase('the label is {label:string}'), patterns);

    expect(capturedBy(regexp, 'the label is "a \\"quoted\\" one"')).toEqual(['"a \\"quoted\\" one"']);
  });

  it('lets no suite type take a capture, even with an identical pattern', () => {
    const registry = new ParameterTypeRegistry();
    registry.defineParameterType(new ParameterType('account', ["customer's|another"], null, () => 'hijacked', true, false));
    registry.defineParameterType(new ParameterType('accountName', ['another'], null, () => 'hijacked', true, false));
    const regexp = compilePhrase(parsePhrase("the order history of {account:(customer's|another)} account"), patterns);

    expect(capturedBy(regexp, 'the order history of another account', registry)).toEqual(['another']);
  });

  it('escapes the options of a choice: they are text, not an expression', () => {
    const regexp = compilePhrase(parsePhrase('costs {price:(1.5|2+)}'), patterns);

    expect(capturedBy(regexp, 'costs 2+')).toEqual(['2+']);
    expect(capturedBy(regexp, 'costs 1x5')).toBeUndefined();
  });

  it('refuses to compile a placeholder whose type is unknown', () => {
    expect(() => compilePhrase(parsePhrase('opens {warehouseId}'), patterns)).toThrow(/no type named "warehouseId"/);
  });
});

describe('withoutCaptureGroups', () => {
  it('makes groups non-capturing, named ones included, leaving classes, escapes and assertions alone', () => {
    expect(withoutCaptureGroups('(a)(?<id>b)[(x)]\\(c\\)(?:d)(?=e)')).toBe('(?:a)(?:b)[(x)]\\(c\\)(?:d)(?=e)');
  });
});
