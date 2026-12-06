import type { MessageKey } from '../i18n';

/** A text of the catalog and its parameters: the reader picks the language in the page, which translates it. */
export interface CatalogText {
  readonly key: MessageKey;
  readonly params?: Readonly<Record<string, string | number | CatalogText | Listed>>;
}

export function catalogText(key: MessageKey, params?: CatalogText['params']): CatalogText {
  return params === undefined ? { key } : { key, params };
}

/**
 * How the texts of a list follow each other: `and`, as the reader's language ends a list; the others, by the
 * separator its catalog writes for them.
 */
export type ListStyle = 'and' | 'comma' | 'dots' | 'sentences';

/** Texts said one after the other, in the reader's language. */
export interface Listed {
  readonly list: readonly ViewText[];
  readonly as: ListStyle;
}

export function listed(list: readonly ViewText[], as: ListStyle): Listed {
  return { list, as };
}

/** Whatever a view shows as a text: as written, from the catalog, or a list of such texts. */
export type ViewText = string | CatalogText | Listed;
