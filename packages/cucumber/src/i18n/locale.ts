export const SUPPORTED_LOCALES = ['en', 'fr'] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_LOCALE';

export interface LocaleSources {
  /** The `locale` of `semantic-cucumber.json`: the team's default. */
  readonly configured?: string;
  /** The `locale` of the user's own settings. */
  readonly preferred?: string;
  /** The value of `SEMANTIC_CUCUMBER_LOCALE`: a one-off override. */
  readonly environment?: string;
}

/**
 * The variable, then the user's preference, then the project's default: the project's language is a
 * team default, which the reader's own preference outweighs.
 *
 * The system language (`LANG`) is deliberately not a source: a report must not change language
 * with the machine that produced it (CI, a colleague's laptop).
 */
export function resolveLocale(sources: LocaleSources): Locale {
  if (isSet(sources.environment)) return supportedLocale(sources.environment, LOCALE_ENVIRONMENT_VARIABLE);
  if (isSet(sources.preferred)) return supportedLocale(sources.preferred, 'the user settings "locale"');
  if (isSet(sources.configured)) return supportedLocale(sources.configured, 'semantic-cucumber.json "locale"');
  return DEFAULT_LOCALE;
}

function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== '';
}

export class UnsupportedLocaleError extends Error {
  constructor(value: string, source: string) {
    super(`Unsupported locale "${value}" in ${source}; supported: ${SUPPORTED_LOCALES.join(', ')}.`);
  }
}

/** A regional tag (`fr-FR`) settles on its language: the catalogs are per language. */
function supportedLocale(value: string, source: string): Locale {
  const language = value.trim().split(/[-_]/)[0]?.toLowerCase();
  const supported = SUPPORTED_LOCALES.find((locale) => locale === language);
  if (supported === undefined) {
    throw new UnsupportedLocaleError(value, source);
  }
  return supported;
}
