import type { Catalog } from './message';

export type MessageParameters = Readonly<Record<string, string | number>>;

export type Translate<Key extends string> = (key: Key, parameters?: MessageParameters) => string;

/**
 * Self-contained on purpose: the report injects its source (`toString`) into the page, where no
 * module-level helper exists.
 */
export function createTranslator<Key extends string>(catalog: Catalog<Key>, locale: string): Translate<Key> {
  const pluralRules = new Intl.PluralRules(locale);
  const numberFormat = new Intl.NumberFormat(locale);

  return (key, parameters) => {
    const message = catalog[key];
    let wording: string;
    if (typeof message === 'string') {
      wording = message;
    } else {
      const count = parameters?.count;
      if (typeof count !== 'number') throw new Error(`Message "${key}" is plural: it needs a numeric "count" parameter.`);
      wording = message[pluralRules.select(count)] ?? message.other;
    }
    // `{{` and `}}` stand for literal braces: a wording may quote a Cucumber expression's `{actor}`.
    return wording.replace(/\{\{|\}\}|\{(\w+)\}/g, (whole, name: string | undefined) => {
      if (name === undefined) return whole[0] as string;
      const value = parameters?.[name];
      if (value === undefined) throw new Error(`Message "${key}" expects the parameter "${name}".`);
      return typeof value === 'number' ? numberFormat.format(value) : value;
    });
  };
}
