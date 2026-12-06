import { fileURLToPath } from 'node:url';

export const REPOSITORY_ROOT = fileURLToPath(new URL('../../../../../../../../', import.meta.url));

/** The folder the bench writes into, outside the repository: the reports it writes are the author's, not published. */
export function outputDirectory(script: string): string {
  const directory = process.argv[2];
  if (directory === undefined) throw new Error(`Usage: npx tsx ${script} <output directory> …`);
  return directory;
}
