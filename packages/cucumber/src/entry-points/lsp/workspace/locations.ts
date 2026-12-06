import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Location, Range } from '../protocol';

export const uriOf = (file: string): string => pathToFileURL(file).href;

export const lineRange = (line: number, start = 0, end = start): Range => ({ start: { line, character: start }, end: { line, character: end } });

/** The place of an offset of a text, as an editor counts lines and characters. */
export function positionAt(text: string, offset: number): Range['start'] {
  const before = text.slice(0, offset).split('\n');
  return { line: before.length - 1, character: before.at(-1)!.length };
}

export const locationAt = (file: string, line: number): Location => ({ uri: uriOf(file), range: lineRange(line) });

/** A Markdown link any IDE opens: the file at its 1-based line. */
export function fileLink(root: string, file: string, line: number, label = path.relative(root, file)): string {
  return `[${escapeMarkdown(label)}](${uriOf(file)}#L${line + 1})`;
}

/** What would break a link's text; a path's dots and dashes stay as they are written. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]]/g, '\\$&');
}
