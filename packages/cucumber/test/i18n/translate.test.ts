import { describe, expect, it } from 'vitest';
import { createTranslator, type Catalog } from '../../src/i18n';

const catalog = {
  greeting: 'Hello',
  scenarioCount: { one: '{count} scenario on {page}', other: '{count} scenarios on {page}' },
  coverage: '{touched} of {seen} actions',
} satisfies Catalog;

describe('createTranslator', () => {
  it('renders a plain message as is', () => {
    expect(createTranslator(catalog, 'en')('greeting')).toBe('Hello');
  });

  it('replaces each named parameter', () => {
    expect(createTranslator(catalog, 'en')('coverage', { touched: 3, seen: 7 })).toBe('3 of 7 actions');
  });

  it('picks the plural form by language', () => {
    const translate = createTranslator(catalog, 'en');
    expect(translate('scenarioCount', { count: 1, page: 'Home' })).toBe('1 scenario on Home');
    expect(translate('scenarioCount', { count: 0, page: 'Home' })).toBe('0 scenarios on Home');
  });

  it('follows French plural rules, where zero is singular', () => {
    const french = { scenarioCount: { one: '{count} scénario', other: '{count} scénarios' } } satisfies Catalog;
    expect(createTranslator(french, 'fr')('scenarioCount', { count: 0 })).toBe('0 scénario');
  });

  it('falls back to the "other" form when the language’s category is not written', () => {
    const french = { scenarioCount: { one: '{count} scénario', other: '{count} scénarios' } } satisfies Catalog;
    expect(createTranslator(french, 'fr')('scenarioCount', { count: 1_000_000 })).toBe('1\u202f000\u202f000 scénarios');
  });

  it('formats numbers by language', () => {
    expect(createTranslator(catalog, 'en')('coverage', { touched: 1200, seen: 3400 })).toBe('1,200 of 3,400 actions');
  });

  it('refuses a plural message without a count', () => {
    expect(() => createTranslator(catalog, 'en')('scenarioCount', { page: 'Home' })).toThrow(
      'Message "scenarioCount" is plural: it needs a numeric "count" parameter.',
    );
  });

  it('renders a doubled brace as a literal brace, without looking for a parameter in it', () => {
    const quoting = { example: "When.ActorPerforms('{{actor}} opens {page}')" } satisfies Catalog;
    expect(createTranslator(quoting, 'en')('example', { page: 'home' })).toBe("When.ActorPerforms('{actor} opens home')");
  });

  it('refuses a missing parameter rather than show its name', () => {
    expect(() => createTranslator(catalog, 'en')('coverage', { touched: 3 })).toThrow(
      'Message "coverage" expects the parameter "seen".',
    );
  });
});
