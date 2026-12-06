import { describe, expect, it } from 'vitest';
import { resolveLocale } from '../../src/i18n';

describe('resolveLocale', () => {
  it('is English when nothing is set', () => {
    expect(resolveLocale({})).toBe('en');
  });

  it('takes the environment variable when no file sets it', () => {
    expect(resolveLocale({ environment: 'fr' })).toBe('fr');
  });

  it('prefers the environment variable, a one-off override, to any file', () => {
    expect(resolveLocale({ configured: 'en', preferred: 'en', environment: 'fr' })).toBe('fr');
  });

  it('prefers the user’s setting to the project’s default', () => {
    expect(resolveLocale({ configured: 'en', preferred: 'fr' })).toBe('fr');
  });

  it('treats an empty value as absent', () => {
    expect(resolveLocale({ configured: '  ', environment: '' })).toBe('en');
  });

  it('brings a regional variant back to its language', () => {
    expect(resolveLocale({ configured: 'fr-FR' })).toBe('fr');
    expect(resolveLocale({ environment: 'FR_ca' })).toBe('fr');
  });

  it('refuses an unshipped language, naming its source and the possible languages', () => {
    expect(() => resolveLocale({ configured: 'xx' })).toThrow(
      'Unsupported locale "xx" in semantic-cucumber.json "locale"; supported: en, fr.',
    );
    expect(() => resolveLocale({ environment: 'de' })).toThrow('in SEMANTIC_CUCUMBER_LOCALE');
    expect(() => resolveLocale({ preferred: 'de' })).toThrow('in the user settings "locale"');
  });
});
