import { createHash } from 'node:crypto';
import { embedJsonInScript } from '../../../support/script-json';
import { CATALOGS } from '../../../i18n/catalogs';
import { SUPPORTED_LOCALES, type Locale } from '../../../i18n/locale';

/** Where a page of the server finds the catalogs its dictionaries lend, keyed by language, as the report's are. */
export const DICTIONARY_NAME = '__reportDictionary';

const DICTIONARY_ROUTE = '/__semantic-cucumber/dictionary/';

interface Dictionary {
  readonly address: string;
  readonly script: string;
}

const dictionaries = new Map<Locale, Dictionary>();

function dictionaryOf(locale: Locale): Dictionary {
  const known = dictionaries.get(locale);
  if (known !== undefined) return known;
  const catalog = embedJsonInScript({ [locale]: CATALOGS[locale] });
  const script = `window.${DICTIONARY_NAME} = Object.assign(window.${DICTIONARY_NAME} || {}, ${catalog});`;
  const digest = createHash('sha256').update(script).digest('hex').slice(0, 12);
  const dictionary = { address: `${DICTIONARY_ROUTE}${locale}.${digest}.js`, script };
  dictionaries.set(locale, dictionary);
  return dictionary;
}

/** The address a page in `locale` loads its dictionary from: a route of the server, a file of the exported site. */
export function dictionaryAddress(locale: Locale): string {
  return dictionaryOf(locale).address;
}

/** The dictionary answered at `route`, none where no dictionary lives. */
export function dictionaryAt(route: string): string | undefined {
  return SUPPORTED_LOCALES.map(dictionaryOf).find((dictionary) => dictionary.address === route)?.script;
}
