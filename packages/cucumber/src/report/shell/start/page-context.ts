import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { ExplorerScenario, LentExplorer } from '../../pages/run-report/back/explorer/page-link/lent-explorer';
import { NO_NAVIGATION, type PageCommands, type PageNavigation } from '../navigation/page-link';

export type Translate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

/** A text of a view: a catalog key and its parameters, a list of texts, or data said as it is. */
export type ViewText = string | number | CatalogText | ListedText;

interface CatalogText {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/** Texts said one after the other, as the reader's language separates them (`ListStyle`). */
interface ListedText {
  readonly list: readonly ViewText[];
  readonly as: 'and' | 'comma' | 'dots' | 'sentences';
}

const SEPARATOR_KEYS = { comma: 'list.comma', dots: 'list.dots', sentences: 'list.sentences' } as const;

/** What the page around a screen lends it, to lead elsewhere: none in a page no server serves. */
export type PageActions = Readonly<Record<string, unknown>>;

/** Where the page is shown, which changes what a screen draws. */
export interface ReportPlace {
  /** Where a served page writes a domain's tag; none in a page read as a file, which has nobody to write. */
  readonly tagsAddress: string | null;
  /** Answered by the server; published on a site; opened as a file: the browser alone knows (its page's marks, its address). */
  readonly served: boolean;
  readonly site: boolean;
  readonly file: boolean;
}

/** How a screen and its page reach each other: the page's navigation, the commands a screen lends it, its explorer. */
export interface PageLink {
  readonly navigation: PageNavigation;
  readonly commands: PageCommands;
  /** The explorer's store, on the report of a run only. */
  readonly explorer?: LentExplorer<ExplorerScenario>;
}

const NOWHERE: ReportPlace = { tagsAddress: null, served: false, site: false, file: false };

/** What every component reads from the root of its screen. */
export interface PageContext {
  readonly locale: string;
  readonly translateKey: Translate;
  readonly actions: PageActions;
  readonly place: ReportPlace;
  readonly navigation: PageNavigation;
  readonly commands: PageCommands;
  readonly explorer?: LentExplorer<ExplorerScenario>;
}

export function pageContextOf(
  locale: string,
  translate: Translate,
  actions: PageActions = {},
  place: ReportPlace = NOWHERE,
  link: PageLink = { navigation: NO_NAVIGATION, commands: {} },
): PageContext {
  return { locale, translateKey: translate, actions, place, ...link };
}

export function translatorOf(translate: Translate, locale: string): (text: ViewText) => string {
  // A number stays a number down to the catalog: a plural wording reads its count as one.
  const valueOf = (value: unknown): unknown => (isListedText(value) || isCatalogText(value) ? textOf(value) : value);
  const listOf = (listed: ListedText): string => {
    const items = listed.list.map((item) => String(textOf(item)));
    if (listed.as === 'and') return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
    return items.join(translate(SEPARATOR_KEYS[listed.as]));
  };
  const textOf = (text: ViewText): string | number => {
    if (isListedText(text)) return listOf(text);
    if (!isCatalogText(text)) return text;
    const params = Object.fromEntries(Object.entries(text.params ?? {}).map(([name, value]) => [name, valueOf(value)]));
    return translate(text.key, params);
  };
  return (text) => String(textOf(text));
}

function isCatalogText(value: unknown): value is CatalogText {
  return typeof value === 'object' && value !== null && 'key' in value;
}

export function isListedText(value: unknown): value is ListedText {
  return typeof value === 'object' && value !== null && 'list' in value && 'as' in value && Array.isArray((value as ListedText).list);
}

export const PageContextRoot = createContext<PageContext | null>(null);

export function usePageContext(): PageContext & {
  readonly translate: (text: ViewText) => string;
} {
  const context = useContext(PageContextRoot);
  if (context === null) throw new Error('A component of the report is rendered outside its root.');
  return { ...context, translate: translatorOf(context.translateKey, context.locale) };
}
