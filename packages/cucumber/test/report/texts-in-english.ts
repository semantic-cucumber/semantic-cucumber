import type { Locale } from '../../src/i18n';
import { inLanguage } from './pages/run-report/back/home/in-english';

/** A view as a reader of `locale` reads its texts, its lists read whole. */
export function textsIn(value: unknown, locale: Locale): unknown {
  const read = inLanguage(value, locale);
  if (read !== value && typeof read === 'string') return read;
  if (Array.isArray(value)) return value.map((item) => textsIn(item, locale));
  if (typeof value === 'object' && value !== null) {
    if (typeof read === 'string') return read;
    return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, textsIn(field, locale)]));
  }
  return value;
}

/** A view as an English reader reads its texts, its lists read whole. */
export function textsInEnglish(value: unknown): unknown {
  return textsIn(value, 'en');
}
