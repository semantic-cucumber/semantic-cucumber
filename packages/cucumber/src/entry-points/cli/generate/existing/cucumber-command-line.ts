import { CUCUMBER_RUNNER } from './suite-detection';

/** A command line that runs Cucumber, cut where Cucumber's own arguments start and end. */
interface CucumberCommandParts {
  /** Up to the runner included, with the quote that closes its path: the environment, node and its `--import` that loads a module into Node, the runner. */
  readonly launcher: string;
  /** What Cucumber itself receives. */
  readonly options: string;
  /** From the space before what ends the command on (` && npm run clean`): another command, given nothing. */
  readonly rest: string;
}

// The quote that closes the runner's path would be read as one that opens a text.
const RUNNER_AND_ITS_CLOSING_QUOTE = new RegExp(`(?:${CUCUMBER_RUNNER.source})["']?`);

const ESCAPED = String.raw`\\[\s\S]`;
const QUOTED = String.raw`'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\x60(?:\\[\s\S]|[^\x60\\])*\x60`;
const REDIRECTION = '[<>]&|&>';
const OPENING_PARENTHESIS = String.raw`(?<openingParenthesis>\()`;
const CLOSING_PARENTHESIS = String.raw`(?<closingParenthesis>\s*\))`;
const COMMAND_END_MARK = String.raw`(?<commandEndMark>\s*[;|&]|\s+#)`;
const SHELL_SYNTAX = new RegExp([ESCAPED, QUOTED, REDIRECTION, OPENING_PARENTHESIS, CLOSING_PARENTHESIS, COMMAND_END_MARK].join('|'), 'g');

export function splitAtCucumber(command: string): CucumberCommandParts | undefined {
  const cucumber = RUNNER_AND_ITS_CLOSING_QUOTE.exec(command);
  if (cucumber === null) return undefined;
  const end = cucumber.index + cucumber[0].length;
  const optionsEnd = end + endOfOptions(command.slice(end));
  return { launcher: command.slice(0, end), options: command.slice(end, optionsEnd), rest: command.slice(optionsEnd) };
}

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
