import { REPORT_PAGE, RUN_FILE } from '../../../../configuration/project/reports-layout';
import { REPORT_FORMATTER, type LoadFlag } from './cucumber-configuration';
import { CUCUMBER_RUNNER } from './suite-detection';

/** What a suite's own Cucumber command needs to run its semantic steps and write the report. */
export interface CommandPatch {
  /** `test/integration/semantics/**\/*.ts`: loaded before the steps, which import from it. */
  readonly semanticsGlob: string;
  /** The integration tests root, for the report's analysis. */
  readonly root: string;
  /** Where the report and its run trace go. */
  readonly reports: string;
  // Cucumber keeps one formatter per destination: the one the configuration file gives, or a second report is written.
  readonly reportDestination?: string;
}

const LOAD_FLAGS = ['--require', '--import'];

/**
 * How an argument is quoted. `posix` for a shell script, which only `sh` runs. `portable` for an npm script, which npm
 * runs with `cmd` on Windows: there an apostrophe quotes nothing, and Cucumber got `'{root:.,…}'`
 * as its options. Double quotes, with the JSON's own escaped, mean the same to `sh` and to `cmd`.
 */
export type ShellQuoting = 'posix' | 'portable';

const QUOTE: Readonly<Record<ShellQuoting, string>> = { posix: "'", portable: '"' };

/**
 * A JSON value as one quoted shell argument. Its paths are written with `/`: a backslash means one thing to `sh`
 * inside double quotes and another to the Windows command line.
 */
export function quotedJson(value: unknown, quoting: ShellQuoting): string {
  const json = JSON.stringify(value);
  return quoting === 'posix' ? `'${json}'` : `"${json.replace(/"/g, '\\"')}"`;
}

/**
 * A Cucumber command line, made to load `semantics/` and to write the report. Unchanged when it
 * already does both, or when it does not run Cucumber. The semantics are loaded with the
 * same flag as the first steps file, just before it, and always quoted; when the steps are named by a
 * configuration file that could not be edited, with that file's flag (`configurationFlag`). The report formatter gets a
 * destination: without one it takes stdout, and Cucumber keeps a single stdout formatter — it would
 * silently replace the suite's own `pretty` or `summary`.
 */
export function patchCucumberCommand(command: string, patch: CommandPatch, configurationFlag?: LoadFlag, quoting: ShellQuoting = 'posix'): string {
  const parts = splitAtCucumber(command);
  if (parts === undefined) return command;

  const withSemantics = `${parts.launcher}${loadingSemantics(quotingGlobs(parts.options, quoting), patch, configurationFlag, quoting)}`;
  return `${writingReport(withSemantics, patch, quoting)}${parts.rest}`;
}

/** The command with `semantics/` loaded before its steps, as `init --existing` writes it. */
export function withSemanticsLoaded(command: string, semanticsGlob: string, configurationFlag?: LoadFlag, quoting: ShellQuoting = 'posix'): string {
  const parts = splitAtCucumber(command);
  if (parts === undefined) return command;
  return `${parts.launcher}${loadingSemantics(parts.options, { semanticsGlob, root: '', reports: '' }, configurationFlag, quoting)}${parts.rest}`;
}

interface CucumberCommandParts {
  /** Up to the runner included: the environment, node and its `--import` that loads a module into Node, the runner. */
  readonly launcher: string;
  /** What Cucumber itself receives. */
  readonly options: string;
  /** From the space before what ends the command on (` && npm run clean`): another command, given nothing. */
  readonly rest: string;
}

function splitAtCucumber(command: string): CucumberCommandParts | undefined {
  const cucumber = CUCUMBER_RUNNER.exec(command);
  if (cucumber === null) return undefined;
  const end = cucumber.index + cucumber[0].length;
  const optionsEnd = end + endOfOptions(command.slice(end));
  return { launcher: command.slice(0, end), options: command.slice(end, optionsEnd), rest: command.slice(optionsEnd) };
}

const ESCAPED = String.raw`\\[\s\S]`;
const QUOTED = String.raw`'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\x60(?:\\[\s\S]|[^\x60\\])*\x60`;
const REDIRECTION = '[<>]&|&>';
const OPENING_PARENTHESIS = String.raw`(?<openingParenthesis>\()`;
const CLOSING_PARENTHESIS = String.raw`(?<closingParenthesis>\s*\))`;
const COMMAND_END_MARK = String.raw`(?<commandEndMark>\s*[;|&]|\s+#)`;
const SHELL_SYNTAX = new RegExp([ESCAPED, QUOTED, REDIRECTION, OPENING_PARENTHESIS, CLOSING_PARENTHESIS, COMMAND_END_MARK].join('|'), 'g');

/** Where the shell stops giving arguments to the command: at an end mark, or at the parenthesis that closes its subshell. */
function endOfOptions(options: string): number {
  let openParentheses = 0;
  for (const { index, groups = {} } of options.matchAll(SHELL_SYNTAX)) {
    const { openingParenthesis, closingParenthesis, commandEndMark } = groups;
    if (openingParenthesis !== undefined) openParentheses += 1;
    else if (closingParenthesis !== undefined && openParentheses > 0) openParentheses -= 1;
    else if ((closingParenthesis ?? commandEndMark) !== undefined && openParentheses === 0) return index;
  }
  return options.length;
}

function loadingSemantics(options: string, patch: CommandPatch, configurationFlag: LoadFlag | undefined, quoting: ShellQuoting): string {
  if (options.includes(patch.semanticsGlob)) return options;
  const load = new RegExp(`(${LOAD_FLAGS.join('|')})(\\s+|=)(['"]?)([^\\s'"]+)\\3`);
  const steps = load.exec(options);
  if (steps === null) return configurationFlag === undefined ? options : besideConfiguration(options, patch, configurationFlag, quoting);

  const [whole, flag, separator, quote] = steps;
  // Always quoted: unquoted, the shell expands `**` as `*` (no globstar) and Cucumber gets only the
  // files one level down — init.ts and every view in a domain silently left out.
  const semantics = `${flag}${separator}${quote || QUOTE[quoting]}${patch.semanticsGlob}${quote || QUOTE[quoting]} `;
  return `${options.slice(0, steps.index)}${semantics}${whole}${options.slice(steps.index + whole.length)}`;
}

/**
 * The suite's own steps glob, quoted as well: unquoted, the shell expands `**` as `*`
 * and a steps subfolder silently drops out of the run.
 */
function quotingGlobs(options: string, quoting: ShellQuoting): string {
  const unquotedGlob = new RegExp(`(${LOAD_FLAGS.join('|')})(\\s+|=)([^\\s'"]*\\*[^\\s'"]*)(?=\\s|$)`, 'g');
  return options.replace(unquotedGlob, (_whole, flag: string, separator: string, glob: string) => `${flag}${separator}${QUOTE[quoting]}${glob}${QUOTE[quoting]}`);
}

/**
 * Cucumber adds a command line's `--require`/`--import` after the configuration file's own: only
 * used when that file's support paths could not be edited, since a step built on a page then runs
 * before `init.ts` has declared the browser.
 */
function besideConfiguration(options: string, patch: CommandPatch, flag: LoadFlag, quoting: ShellQuoting): string {
  return ` ${flag} ${QUOTE[quoting]}${patch.semanticsGlob}${QUOTE[quoting]}${options}`;
}

function writingReport(command: string, patch: CommandPatch, quoting: ShellQuoting): string {
  if (command.includes(REPORT_FORMATTER)) return command;
  const options = quotedJson({ root: patch.root, run: `${patch.reports}/${RUN_FILE}`, out: `${patch.reports}/${REPORT_PAGE}` }, quoting);
  const formatter = `--format ${REPORT_FORMATTER}:${patch.reportDestination ?? `${patch.reports}/.semantic-report.stream`} --format-options ${options}`;

  // Before `--exit` or the arguments that follow the command's own options (`--name "$2"`), at the end otherwise.
  const anchor = /\s--exit\b/.exec(command);
  return anchor === null ? `${command} ${formatter}` : `${command.slice(0, anchor.index)} ${formatter}${command.slice(anchor.index)}`;
}

/** Whether a command already has what `patchCucumberCommand` would add. */
export function isPatched(command: string, patch: CommandPatch, configurationFlag?: LoadFlag, quoting: ShellQuoting = 'posix'): boolean {
  return patchCucumberCommand(command, patch, configurationFlag, quoting) === command;
}
