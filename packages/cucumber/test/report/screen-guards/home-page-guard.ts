import { CATALOGS, createTranslator, type MessageKey } from '../../../src/i18n';

const translate = createTranslator(CATALOGS.en, 'en');

interface Shown {
  readonly key: MessageKey;
  readonly params?: Readonly<Record<string, unknown>>;
}

const isShown = (value: unknown): value is Shown =>
  typeof value === 'object' && value !== null && typeof (value as { key?: unknown }).key === 'string' && Object.keys(value).every((name) => name === 'key' || name === 'params');

/** The words of a text, whatever its markup, case and punctuation: what the eye compares. */
export const wordsOf = (text: string): string => text.replace(/<[^>]*>/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function said(text: Shown): string {
  const params = Object.fromEntries(Object.entries(text.params ?? {}).map(([name, value]) => [name, isShown(value) || isListed(value) ? saidWhole(value) : (value as string | number)]));
  return translate(text.key, params);
}

interface Listed {
  readonly list: readonly unknown[];
  readonly as: 'and' | 'comma' | 'dots' | 'sentences';
}

const isListed = (value: unknown): value is Listed =>
  typeof value === 'object' && value !== null && typeof (value as { as?: unknown }).as === 'string' && Array.isArray((value as { list?: unknown }).list);

const SEPARATOR_KEYS = { comma: 'list.comma', dots: 'list.dots', sentences: 'list.sentences' } as const;

function saidWhole(value: unknown): string {
  if (isListed(value)) {
    const items = value.list.map(saidWhole);
    return value.as === 'and' ? new Intl.ListFormat('en', { type: 'conjunction' }).format(items) : items.join(translate(SEPARATOR_KEYS[value.as]));
  }
  return isShown(value) ? said(value) : String(value);
}

/** What a field of the view shows in English, one entry per item of a list. */
export function displayedOf(value: unknown): string[] {
  if (isShown(value)) return [said(value)];
  if (isListed(value)) return [saidWhole(value)];
  if (Array.isArray(value)) return value.flatMap(displayedOf);
  if (typeof value === 'object' && value !== null && 'tag' in value) return [String((value as { tag: unknown }).tag)];
  // A part of a sentence already said, bold or not.
  if (typeof value === 'object' && value !== null && typeof (value as { text?: unknown }).text === 'string') return [(value as { text: string }).text];
  if (typeof value === 'string' || typeof value === 'number') return [String(value)];
  return [];
}

export function fieldAt(view: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((at, name) => (at === null || at === undefined ? undefined : (at as Record<string, unknown>)[name]), view);
}

/** Every leaf of the view, by its path: a text of the catalog counts as one leaf. */
export function leavesOf(value: unknown, path = ''): string[] {
  if (value === null || value === undefined || typeof value === 'boolean') return [];
  if (isShown(value) || isListed(value) || typeof value !== 'object') return [path];
  if (Array.isArray(value)) return value.flatMap((item, index) => leavesOf(item, `${path}.${index}`));
  return Object.entries(value).flatMap(([name, inner]) => leavesOf(inner, path === '' ? name : `${path}.${name}`));
}

// A wording writes some characters as entities (« &amp; »): read as the page shows them.
const withoutEntities = (wording: string): string => wording.replace(/&[a-z]+;|&#\d+;/g, ' ');
const WORDINGS: readonly string[] = Object.values(CATALOGS.en).flatMap((message) => (typeof message === 'string' ? [message] : Object.values(message))).map((wording) => withoutEntities(wording ?? ''));

/** Every fixed wording of the catalog, in words, split where a parameter goes. */
export const FIXED_WORDINGS: readonly string[] = WORDINGS.flatMap((wording) => wording.split(/\{\w+\}/))
  .map(wordsOf)
  .filter((words) => words.length > 0);

/** The wordings that take no parameter, whole: one shown entire computed nothing, digits or not. */
export const WHOLE_WORDINGS: ReadonlySet<string> = new Set(WORDINGS.filter((wording) => !/\{\w+\}/.test(wording)).map(wordsOf));
