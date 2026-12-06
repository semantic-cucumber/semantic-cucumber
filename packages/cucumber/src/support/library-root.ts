import fs from 'node:fs';
import path from 'node:path';
import { libraryDirectory } from './caller-attribution';

const PACKAGE_NAME = '@semantic-cucumber/cucumber';

/**
 * The folder of the library's package — both its `src/` and its `dist/`: a suite run through tsx may load the
 * sources while the formatters run the build, and both are the library's own code.
 */
export function libraryPackageRoot(from: string | undefined = libraryDirectory): string | undefined {
  for (let directory = from; directory !== undefined; ) {
    const manifest = path.join(directory, 'package.json');
    if (fs.existsSync(manifest) && (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { name?: string }).name === PACKAGE_NAME) return directory;
    const parent = path.dirname(directory);
    directory = parent === directory ? undefined : parent;
  }
  return undefined;
}
