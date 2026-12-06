import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Looked up on disk: `<name>/package.json` is unreachable by require when the exports map omits it.
export function packageManifest(directory: string, packageName: string): string | undefined {
  const lookupPaths = createRequire(path.join(directory, 'package.json')).resolve.paths(packageName) ?? [];
  return lookupPaths.map((candidate) => path.join(candidate, packageName, 'package.json')).find((file) => fs.existsSync(file));
}
