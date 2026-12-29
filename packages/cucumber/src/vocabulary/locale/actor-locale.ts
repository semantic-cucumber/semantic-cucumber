import type { Adapters } from '@semantic-cucumber/system/adapters';

type Locale = Adapters.Locale;

const KNOWN: readonly string[] = ['language', 'timezone'] satisfies readonly (keyof Locale)[];
const locales = new WeakMap<object, Locale>();

/** What the actor was given so far, a later value replacing an earlier one. */
export function localeOf(actor: object): Locale {
  return locales.get(actor) ?? {};
}

export function giveLocale(actor: object, locale: Locale): void {
  const unknown = Object.keys(locale).find((name) => !KNOWN.includes(name));
  if (unknown !== undefined) throw new Error(`useLocale() knows no "${unknown}". It takes ${KNOWN.join(', ')}.`);
  const { language, timezone } = locale;
  if (language !== undefined) refuseUnreadable(language, 'language', 'fr-FR', () => Intl.getCanonicalLocales(language));
  if (timezone !== undefined) refuseUnreadable(timezone, 'time zone', 'Europe/Paris', () => new Intl.DateTimeFormat('en', { timeZone: timezone }));
  locales.set(actor, { ...localeOf(actor), ...(language === undefined ? {} : { language }), ...(timezone === undefined ? {} : { timezone }) });
}

function refuseUnreadable(value: string, kind: string, example: string, read: () => unknown): void {
  try {
    read();
  } catch (error) {
    throw new Error(`useLocale() was given "${value}", which is no ${kind}. Write one like "${example}".`, { cause: error });
  }
}
