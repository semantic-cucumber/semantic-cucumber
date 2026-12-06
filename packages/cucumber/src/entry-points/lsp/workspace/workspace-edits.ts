import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appliedEdits } from './feature-edits';
import type { Range, WizardFile } from '../protocol';

/** A file as an edit leaves it: its text before (none when it creates it) and after. */
export interface FileText {
  readonly uri: string;
  readonly before?: string;
  readonly after: string;
}

/** A file an assistant writes, with what it brings to the scenario: said to the author before it is written. */
export interface FileWritten extends FileText {
  readonly why: string;
}

interface TextEdit {
  readonly range: Range;
  readonly newText: string;
}

/** A file that exists, written anew. */
export type ChangedFile = FileText & { readonly before: string };

/** The LSP `WorkspaceEdit` of files that all exist, as a code action carries it. */
export function changesEdit(files: readonly ChangedFile[]): { changes: { [uri: string]: TextEdit[] } } {
  return { changes: Object.fromEntries(files.map((file) => [file.uri, [wholeText(file.before, file.after)]])) };
}

/**
 * The LSP `WorkspaceEdit` that writes these files, each replaced whole: an assistant rewrites a file in one piece,
 * imports and declaration together. A file to create needs `documentChanges`, which every client applies in order.
 */
export function workspaceEdit(files: readonly FileText[]): unknown {
  if (files.every((file): file is ChangedFile => file.before !== undefined)) return changesEdit(files);
  return {
    documentChanges: files.flatMap((file) => [
      ...(file.before === undefined ? [{ kind: 'create', uri: file.uri }] : []),
      { textDocument: { uri: file.uri, version: null }, edits: [wholeText(file.before ?? '', file.after)] },
    ]),
  };
}

/** The files as the author reads them before finishing, their paths from the root the project is shown from. */
export function filesShown(displayRoot: string, files: readonly FileWritten[]): WizardFile[] {
  return files.map((file) => ({
    path: path.relative(displayRoot, fileURLToPath(file.uri)),
    uri: file.uri,
    created: file.before === undefined,
    why: file.why,
    ...(file.before === undefined ? {} : { before: file.before }),
    after: file.after,
  }));
}

type WorkspaceEditShape =
  | { readonly changes: Readonly<Record<string, readonly TextEdit[]>> }
  | { readonly documentChanges: readonly ({ readonly kind: 'create'; readonly uri: string } | { readonly textDocument: { readonly uri: string }; readonly edits: readonly TextEdit[] })[] };

/**
 * The edit with a file's edits, made against `from`, turned into one that writes their outcome over `onto`: what an
 * assistant changed in a text the editor does not hold yet, written over the text it holds.
 */
export function rebasedEdit(edit: unknown, uri: string, from: string, onto: string): unknown {
  const shaped = edit as WorkspaceEditShape;
  if ('changes' in shaped) return { changes: { ...shaped.changes, [uri]: [wholeText(onto, appliedEdits(from, shaped.changes[uri] ?? []))] } };
  const index = shaped.documentChanges.findIndex((change) => 'textDocument' in change && change.textDocument.uri === uri);
  const found = shaped.documentChanges[index];
  const edits = found !== undefined && 'edits' in found ? found.edits : [];
  const rebased = { textDocument: { uri, version: null }, edits: [wholeText(onto, appliedEdits(from, edits))] };
  return { documentChanges: index === -1 ? [...shaped.documentChanges, rebased] : shaped.documentChanges.map((change, at) => (at === index ? rebased : change)) };
}

function wholeText(before: string, after: string): TextEdit {
  const lines = before.split('\n');
  return { range: { start: { line: 0, character: 0 }, end: { line: lines.length - 1, character: lines.at(-1)!.length } }, newText: after };
}
