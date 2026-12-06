import fs from 'node:fs';
import { directoryEntries } from '../../support/directory-entries';
import type { Indent } from '../templates/templates';

/** The indentation of the first indented line of a source, JSDoc continuations aside. */
export function indentOfSource(source: string): Indent | undefined {
  return /^([ \t]+)[^\s*]/m.exec(source)?.[1];
}

/** The indentation the TypeScript files of a folder use: the first one that shows any, in a stable order. */
export function indentOfTypeScriptIn(folder: string): Indent | undefined {
  for (const file of typeScriptFilesIn(folder)) {
    const indent = indentOfSource(fs.readFileSync(file, 'utf8'));
    if (indent !== undefined) return indent;
  }
  return undefined;
}

function typeScriptFilesIn(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return directoryEntries(folder).flatMap((entry) => {
    if (entry.kind === 'directory') return entry.name === 'node_modules' ? [] : typeScriptFilesIn(entry.path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [entry.path] : [];
  });
}
