
import { isListedText, translatorOf, type ViewText, type Translate } from '../start/page-context';
import { escapeHtml } from '../../../support/html-escape';

/** A text of the catalog that carries its own markup: its data escaped, its markup kept, as the page writes it. */
export function markupTranslatorOf(translateKey: Translate, locale: string): (text: ViewText) => string {
  const translate = translatorOf(translateKey, locale);
  const markupOf = (text: ViewText): string => {
    if (typeof text !== 'object' || text === null) return escapeHtml(String(text));
    if (isListedText(text)) return escapeHtml(translate(text));
    const params = Object.fromEntries(
      Object.entries(text.params ?? {}).map(([name, value]) => [
        name,
        typeof value === 'object' && value !== null ? translate(value as ViewText) : typeof value === 'number' ? value : escapeHtml(String(value)),
      ]),
    );
    return translateKey(text.key, params);
  };
  return markupOf;
}
