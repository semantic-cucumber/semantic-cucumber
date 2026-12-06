import { CATALOGS, createTranslator, type Locale } from '../../../../../../src/i18n';
import type { Listed, CatalogText } from '../../../../../../src/support/view-text';

type Translate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

/** Never equal to anything: a test whose expectation is still to compute fails. */
export const TO_COMPUTE = Symbol('expectation still to compute from the validated rule');

function isShown(value: unknown): value is CatalogText {
  return (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    typeof (value as { key: unknown }).key === 'string' &&
    Object.keys(value).every((name) => name === 'key' || name === 'params')
  );
}

const SEPARATOR_KEYS = { comma: 'list.comma', dots: 'list.dots', sentences: 'list.sentences' } as const;

function isListed(value: unknown): value is Listed {
  return typeof value === 'object' && value !== null && typeof (value as { as?: unknown }).as === 'string' && Array.isArray((value as { list?: unknown }).list);
}

function saidIn(translate: Translate, locale: Locale, text: CatalogText | Listed): string {
  if ('list' in text) {
    const items = text.list.map((item) => (typeof item === 'string' ? item : saidIn(translate, locale, item)));
    return text.as === 'and' ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(items) : items.join(translate(SEPARATOR_KEYS[text.as]));
  }
  const params = Object.fromEntries(Object.entries(text.params ?? {}).map(([name, value]) => [name, typeof value === 'object' ? saidIn(translate, locale, value) : value]));
  return translate(text.key, params);
}

/** The view as a reader of `locale` sees its texts: each text of the catalog in its wording in that language. */
export function inLanguage(value: unknown, locale: Locale): unknown {
  const translate = createTranslator(CATALOGS[locale], locale) as Translate;
  const read = (inner: unknown): unknown => {
    if (isShown(inner) || isListed(inner)) return saidIn(translate, locale, inner);
    if (Array.isArray(inner)) return inner.map(read);
    if (typeof inner === 'object' && inner !== null) return Object.fromEntries(Object.entries(inner).map(([name, field]) => [name, read(field)]));
    return inner;
  };
  return read(value);
}

/** The view as an English reader sees its texts: each text of the catalog in its English wording. */
export function inEnglish(value: unknown): unknown {
  return inLanguage(value, 'en');
}
