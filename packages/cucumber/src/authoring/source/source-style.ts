import { indentOfSource } from './source-indent';

/** How a file writes its code, so that what is added to it reads as written by the same hand. */
export interface SourceStyle {
  readonly indent: string;
  readonly quote: "'" | '"';
}

const DEFAULT_STYLE: SourceStyle = { indent: '  ', quote: "'" };

export function sourceStyleOf(source: string, fallback: SourceStyle = DEFAULT_STYLE): SourceStyle {
  const singles = (source.match(/'/g) ?? []).length;
  const doubles = (source.match(/"/g) ?? []).length;
  return { indent: indentOfSource(source) ?? fallback.indent, quote: singles === doubles ? fallback.quote : doubles > singles ? '"' : "'" };
}

/** A string literal in the quotes of the style. */
export function quoted(text: string, style: SourceStyle): string {
  return `${style.quote}${text.replace(/\\/g, '\\\\').replaceAll(style.quote, `\\${style.quote}`).replace(/\n/g, '\\n')}${style.quote}`;
}
