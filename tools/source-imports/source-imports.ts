import * as path from 'node:path';

export const RELATIVE_SPECIFIER = /((?:\bfrom|\bimport|\brequire|\bdeclare\s+module|\bvi\.mock|\bvi\.importActual(?:<[^>]*>)?)\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]*)\2/g;

const RESOLUTION_SUFFIXES = ['', '.ts', '.tsx', '/index.ts'];

export interface ResolvedImport {
  file: string;
  suffix: string;
}

export function resolvedImport(specifier: string, importer: string, fileExists: (file: string) => boolean): ResolvedImport | undefined {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  for (const suffix of RESOLUTION_SUFFIXES) {
    if (fileExists(base + suffix)) return { file: base + suffix, suffix };
  }
  return undefined;
}

export function importedFiles(text: string, importer: string, fileExists: (file: string) => boolean): string[] {
  const files = [...text.matchAll(RELATIVE_SPECIFIER)].map((match) => resolvedImport(match[3] ?? '', importer, fileExists)?.file);
  return [...new Set(files.filter((file): file is string => file !== undefined))];
}
