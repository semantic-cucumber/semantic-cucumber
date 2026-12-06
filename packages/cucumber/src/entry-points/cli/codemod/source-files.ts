import path from 'node:path';
import { directoryEntries } from '../../../support/directory-entries';

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
]);

/** A fixed list rather than reading `.gitignore`: enough in practice, and no dependency in a command meant to be easy to audit. */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.angular',
  '.next',
  '.nuxt',
]);

/** Sorted so a migration's report is reproducible. */
export function findSourceFiles(root: string): string[] {
  const found: string[] = [];

  const walk = (directory: string): void => {
    for (const entry of directoryEntries(directory)) {
      if (entry.kind === 'directory') {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) walk(entry.path);
        continue;
      }

      if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) found.push(entry.path);
    }
  };

  walk(root);
  return found;
}
