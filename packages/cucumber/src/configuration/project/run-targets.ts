import { RefusedInput } from '../../support/failures/refused-input';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The folders or `.feature` files a `run` is restricted to, as absolute paths; a feature may name the lines of
 * its scenarios or example rows (`ordering.feature:12:30`), as Cucumber reads them — an IDE runs one scenario.
 *
 * A target is read from where the command was typed, then from the integration base: `run
 * features/ordering` works from the repository root as from the suite's folder. One that exists in
 * neither is refused before anything starts — an empty run would pass and say nothing.
 */
export function resolveRunTargets(targets: readonly string[], cwd: string, base: string): string[] {
  return targets.map((target) => {
    const { file, lines } = splitLines(target);
    for (const from of [cwd, base]) {
      const candidate = path.resolve(from, file);
      if (fs.existsSync(candidate)) return `${candidate}${lines}`;
    }
    throw new RefusedInput(`No such folder or .feature file: ${file} (looked from ${cwd} and from ${base}).`);
  });
}

/** `a.feature:12:30` → the file and its `:12:30`; anything else is a path alone. */
function splitLines(target: string): { file: string; lines: string } {
  const match = /^(.+\.feature)((?::\d+)+)$/.exec(target);
  return match === null ? { file: target, lines: '' } : { file: match[1]!, lines: match[2]! };
}
