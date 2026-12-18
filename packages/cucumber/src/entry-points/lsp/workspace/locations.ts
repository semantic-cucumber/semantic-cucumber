import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Location, Range } from '../protocol';
import { markdownText } from './markdown-text';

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
  // A parenthesis left in the address would end the link there, on another file.
  return `[${markdownText(label)}](${uriOf(file).replace(/\(/g, '%28').replace(/\)/g, '%29')}#L${line + 1})`;
}
