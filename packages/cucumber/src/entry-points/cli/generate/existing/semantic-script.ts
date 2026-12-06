import path from 'node:path';
import { REPORT_PAGE, RUN_FILE } from '../../../../configuration/project/reports-layout';
import { quotedJson } from './command-patch';
import { CUCUMBER_RUNNER, type CucumberCommand } from './suite-detection';

export const SEMANTIC_SCRIPT = 'test:integration:semantic';

/**
 * The command that plays the migrated scenarios: the suite's own npm script, filtered on `@semantic`,
 * so they run with its hooks, its world and its environment (`TS_NODE_PROJECT=…`). Only a script whose
 * last command is `cucumber-js` qualifies: npm appends the extra arguments to the very end. Without
 * one, the library's runner, which loads only `semantics/` and `steps/`. Its report goes to a folder of
 * its own: a partial run would otherwise overwrite the full suite's report and trace.
 */
export function semanticScriptOf(commands: readonly CucumberCommand[], reports: string): string {
  const own = path.posix.join(reports, 'semantic');
  const direct = suiteScriptOf(commands);
  if (direct === undefined) return `semantic-cucumber run --tags @semantic --reports ${own}`;
  // Cucumber merges repeated `--format-options`: only the destinations change.
  const destinations = quotedJson({ run: `${own}/${RUN_FILE}`, out: `${own}/${REPORT_PAGE}` }, 'portable');
  return `npm run ${direct.script} -- --tags @semantic --format-options ${destinations}`;
}

/** Only the library's launcher plays every way of doing: cucumber-js plays each step in its default way only. */
export function scriptPlaysEveryWay(script: string): boolean {
  return /\bsemantic-cucumber run\b/.test(script);
}

function suiteScriptOf(commands: readonly CucumberCommand[]): CucumberCommand | undefined {
  return commands.find((command) => command.file === 'package.json' && command.script !== undefined && endsWithCucumber(command.command));
}

function endsWithCucumber(command: string): boolean {
  const last = command.split(/&&|\|\||;/).at(-1) ?? '';
  return CUCUMBER_RUNNER.test(last);
}
