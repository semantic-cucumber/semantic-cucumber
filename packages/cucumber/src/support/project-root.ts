import fs from 'node:fs';
import path from 'node:path';

/** The nearest folder at or above `from` holding a `package.json`; undefined when none does. */
export function projectRootOf(from: string): string | undefined {
  for (let directory = path.resolve(from); ; directory = path.dirname(directory)) {
    if (fs.existsSync(path.join(directory, 'package.json'))) return directory;
    if (path.dirname(directory) === directory) return undefined;
  }
}
