import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

/**
 * The command `npx <bin> ...args` runs, as Node and the package's own script: on Windows `npx` is a `.cmd`, which Node
 * refuses to spawn without a shell, and a shell would split the paths of a user folder holding spaces.
 */
export function packageBin(pkg: string, bin: string, args: readonly string[]): [string, string[]] {
  const manifest = require.resolve(`${pkg}/package.json`);
  const bins = (require(manifest) as { bin: string | Record<string, string> }).bin;
  const script = typeof bins === 'string' ? bins : bins[bin];
  if (script === undefined) throw new Error(`${pkg} has no bin named ${bin}.`);
  return [process.execPath, [path.join(path.dirname(manifest), script), ...args]];
}
