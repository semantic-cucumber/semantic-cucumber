import fs from 'node:fs';
import path from 'node:path';

export type LoadFlag = '--require' | '--import';

export const REPORT_FORMATTER = '@semantic-cucumber/cucumber/execution-report';

// Read from the text, whichever profile holds it: a command writing to the same destination adds no second formatter.
export function declaredReportDestination(configurationSource: string): string | undefined {
  return new RegExp(`${REPORT_FORMATTER}:([^'"\\s,\\]]+)`).exec(configurationSource)?.[1];
}

/** The files Cucumber reads on its own when a command names none, in its order. */
const DEFAULT_CONFIGURATION_FILES = ['cucumber.js', 'cucumber.cjs', 'cucumber.mjs', 'cucumber.json', 'cucumber.yaml', 'cucumber.yml'];

/** The configuration file a `cucumber-js` command reads: the one it names with `--config`, or Cucumber's default. */
export function configurationFileOf(projectRoot: string, command: string): string | undefined {
  const named = /(?:--config|-c)(?:\s+|=)(['"]?)([^\s'"]+)\1/.exec(command)?.[2];
  if (named !== undefined) return fs.existsSync(path.join(projectRoot, named)) ? named : undefined;
  return DEFAULT_CONFIGURATION_FILES.find((file) => fs.existsSync(path.join(projectRoot, file)));
}

/**
 * How a configuration file loads its support code: `import` (ES modules) or `require`. Read from its
 * text, never executed: a configuration may compute its profiles from the environment.
 */
export function loadFlagOf(configurationSource: string): LoadFlag {
  return /(?:^|[\s{,'"])import['"]?\s*:/m.test(configurationSource) ? '--import' : '--require';
}

const INLINE_LIST = /(["']?)\b(require|import)\1(\s*:\s*)\[(\s*)(.?)/g;
const YAML_BLOCK_LIST = /^(\s*)(require|import):[ \t]*\n(\s+)- /gm;

/**
 * The configuration with `glob` first in each support list it writes out (`require: [...]`, `import:`
 * in JSON or YAML), or undefined when it writes none literally. First, because Cucumber loads the
 * support files in order and a step built on a page reads the browser `init.ts` declares; a command
 * line `--require` would only come after the file's own.
 */
export function withSemanticsFirst(configurationSource: string, glob: string): string | undefined {
  if (configurationSource.includes(glob)) return configurationSource;
  let found = false;
  const inline = configurationSource.replace(INLINE_LIST, (_whole, keyQuote: string, key: string, colon: string, space: string, next: string) => {
    found = true;
    const quote = next === '"' || keyQuote === '"' ? '"' : "'";
    const entry = `${quote}${glob}${quote}`;
    return next === ']' ? `${keyQuote}${key}${keyQuote}${colon}[${entry}]` : `${keyQuote}${key}${keyQuote}${colon}[${space}${entry},${space || ' '}${next}`;
  });
  const edited = inline.replace(YAML_BLOCK_LIST, (_whole, indent: string, key: string, itemIndent: string) => {
    found = true;
    return `${indent}${key}:\n${itemIndent}- ${glob}\n${itemIndent}- `;
  });
  return found ? edited : undefined;
}
