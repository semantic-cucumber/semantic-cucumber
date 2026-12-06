import * as path from 'node:path';
import { RELATIVE_SPECIFIER, resolvedImport } from '../../source-imports/source-imports';

export interface ImportContext {
  importerBefore: string;
  importerAfter: string;
  fileExists: (file: string) => boolean;
  movedTo: (file: string) => string;
}

function relativeSpecifier(fromFile: string, toFile: string): string {
  const relative = path.posix.relative(path.posix.dirname(fromFile), toFile);
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function rewrittenSpecifier(specifier: string, context: ImportContext): string {
  const target = resolvedImport(specifier, context.importerBefore, context.fileExists);
  if (target === undefined) return specifier;
  const targetAfter = context.movedTo(target.file);
  if (targetAfter === target.file && context.importerAfter === context.importerBefore) return specifier;
  const written = relativeSpecifier(context.importerAfter, targetAfter);
  return target.suffix === '' ? written : written.slice(0, written.length - target.suffix.length);
}

export function rewrittenImports(text: string, context: ImportContext): string {
  return text.replace(RELATIVE_SPECIFIER, (_match, lead: string, quote: string, specifier: string) => `${lead}${quote}${rewrittenSpecifier(specifier, context)}${quote}`);
}
