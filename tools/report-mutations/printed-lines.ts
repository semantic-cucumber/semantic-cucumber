import { en, type MessageKey } from '../../packages/cucumber/src/i18n/catalogs/en';
import { wordingsOf } from '../../packages/cucumber/src/i18n/message';

/** The values a message was given, by the name of its placeholder. */
export type Said = Readonly<Record<string, string>>;

/**
 * A line of a printed output read back through the wording that wrote it. The wordings come from the lib's
 * English catalog, never copied here: a wording that changes moves the reader with it.
 */
export function lineSaying(line: string, key: MessageKey): Said | undefined {
  const text = line.trim();
  for (const pattern of patternsOf(key)) {
    const match = pattern.exec(text);
    if (match !== null) return { ...match.groups };
  }
  return undefined;
}

/** The first line of the output a message wrote, with its index. */
export function firstLineSaying(lines: readonly string[], key: MessageKey): { readonly index: number; readonly said: Said } | undefined {
  for (const [index, line] of lines.entries()) {
    const said = lineSaying(line, key);
    if (said !== undefined) return { index, said };
  }
  return undefined;
}

/** A count as `Intl.NumberFormat('en')` printed it: `1,234`. */
export function countOf(printed: string | undefined): number {
  return Number((printed ?? '').replace(/,/g, ''));
}

/** The English label of each case kind, `resource not found` for `notFound`, to read a list of them back. */
export function caseKindOf(label: string): string | undefined {
  const key = (Object.keys(en) as MessageKey[]).find((candidate) => candidate.startsWith('case.') && en[candidate] === label);
  return key?.slice('case.'.length);
}

const patterns = new Map<MessageKey, RegExp[]>();

function patternsOf(key: MessageKey): RegExp[] {
  let known = patterns.get(key);
  if (known === undefined) {
    known = wordingsOf(en[key]).map((wording) => patternOf(wording.trim()));
    patterns.set(key, known);
  }
  return known;
}

function patternOf(wording: string): RegExp {
  let source = '';
  let last = 0;
  for (const match of wording.matchAll(/\{\{|\}\}|\{(\w+)\}/g)) {
    source += escaped(wording.slice(last, match.index));
    source += match[1] === undefined ? escaped(match[0][0]!) : `(?<${match[1]}>.+?)`;
    last = match.index + match[0].length;
  }
  return new RegExp(`^${source}${escaped(wording.slice(last))}$`);
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
