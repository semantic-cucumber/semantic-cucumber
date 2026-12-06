import fs from 'node:fs';
import path from 'node:path';

/**
 * The folder holding `features/`, guessed when neither config nor `--root` declares it: the current directory or the
 * `test/integration` convention. That is what lets `run` work without arguments from the repository root.
 */
export function resolveIntegrationBase(candidate: string): string {
  if (fs.existsSync(path.join(candidate, 'features'))) return candidate;
  const conventional = path.join(candidate, 'test', 'integration');
  if (fs.existsSync(path.join(conventional, 'features'))) return conventional;
  return candidate;
}
