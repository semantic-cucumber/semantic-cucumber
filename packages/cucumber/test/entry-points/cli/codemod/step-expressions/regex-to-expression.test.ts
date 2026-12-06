import { describe, expect, it } from 'vitest';
import { expressionLiteral, toCucumberExpression } from '../../../../../src/entry-points/cli/codemod/step-expressions/regex-to-expression';

const converted = (pattern: string, flags = '') => {
  const conversion = toCucumberExpression(pattern, flags);
  return conversion.converted ? conversion.expression : `kept: ${conversion.reason} ${conversion.detail ?? ''}`.trim();
};

describe('toCucumberExpression', () => {
  it('converts the captures steps written with regular expressions use most: quoted string, integer, free text', () => {
    expect(converted('^the carrier "(.*)" is assigned to order "(.*)"$')).toBe('the carrier {string} is assigned to order {string}');
    expect(converted('^PAYMENTS returns no order for the page offset (\\d+) limit (\\d+)$')).toBe('PAYMENTS returns no order for the page offset {int} limit {int}');
    expect(converted('^PAYMENTS returns the orders (.*) for the batch:$')).toBe('PAYMENTS returns the orders {} for the batch:');
    expect(converted("^a user named '([^']*)'$")).toBe('a user named {string}');
  });

  it('says which parameter types the conversion introduces, in order', () => {
    expect(toCucumberExpression('^"([^"]*)" has (-?\\d+) points$', '')).toEqual({ converted: true, expression: '{string} has {int} points', parameterTypes: ['string', 'int'] });
  });

  it('renders optional text and alternative words', () => {
    expect(converted('^(\\d+) items? (?:is|are) left$')).toBe('{int} item(s) is/are left');
    expect(converted('^the user logs (?:out)?$')).toBe('the user logs (out)');
  });

  it('keeps escaped characters as text, and escapes those that mean something in an expression', () => {
    expect(converted('^the price is \\$5\\.00 \\(tax included\\)$')).toBe('the price is $5.00 \\(tax included\\)');
    expect(converted('^a/b$')).toBe('a\\/b');
  });

  // An expression always matches the whole step: an unanchored regex matching a part of it would change meaning.
  it('keeps a regex without anchor', () => {
    expect(converted('the user logs in$')).toBe('kept: unanchored');
    expect(converted('^the user logs in')).toBe('kept: unanchored');
  });

  it('keeps a regex with a flag', () => {
    expect(converted('^hello$', 'i')).toBe('kept: flags i');
  });

  it('keeps what has no equivalent, and names it', () => {
    expect(converted('^the user (\\w+) logs in$')).toBe('kept: construct (\\w+)');
    expect(converted('^an? user$')).toBe('a(n) user');
    expect(converted('^a+ user$')).toBe('kept: construct +');
    expect(converted('^the items? (s)? left$')).toBe('kept: construct (s)?');
    expect(converted('^(?:the|a) user$')).toBe('the/a user');
    expect(converted('^the(?:a|b) user$')).toBe('kept: construct (?:a|b)');
    expect(converted('^[abc] user$')).toBe('kept: construct [');
  });
});

describe('expressionLiteral', () => {
  it('writes a TypeScript string, quotes chosen to escape nothing when possible', () => {
    expect(expressionLiteral('the user {string}')).toBe("'the user {string}'");
    expect(expressionLiteral("the user's {string}")).toBe('"the user\'s {string}"');
    expect(expressionLiteral('a \\(b\\)')).toBe("'a \\\\(b\\\\)'");
  });
});
