/**
 * A changed command line as a reader reads it: the words it gained and lost, not the line twice. A
 * Cucumber command of a real suite runs to some 500 characters; printed before and after, the one option added was
 * nowhere to be seen.
 */

// A quoted argument is one word: `--require 'test/integration/semantics/**/*.ts'` gains two words, not four.
const WORD = /'[^']*'|"(?:[^"\\]|\\.)*"|\S+/g;

const wordsOf = (line: string): string[] => line.match(WORD) ?? [];

/** The runs of consecutive words only one side has, in order: what a command gained, or lost. */
function runsOnlyIn(side: readonly string[], other: readonly string[]): string[] {
  const kept = alignedPositions(side, other);
  const runs: string[] = [];
  let run: string[] = [];
  side.forEach((word, position) => {
    if (!kept.has(position)) {
      run.push(word);
      return;
    }
    if (run.length > 0) runs.push(run.join(' '));
    run = [];
  });
  if (run.length > 0) runs.push(run.join(' '));
  return runs;
}

/**
 * The positions of `left` a longest common subsequence keeps, aligned from the end: an option inserted before one of the same name (`--require 'semantics' --require 'steps'`)
 * reads as inserted where it stands, not as the old one moved after it.
 */
function alignedPositions(left: readonly string[], right: readonly string[]): Set<number> {
  const lengths = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      lengths[row]![column] = unquoted(left[row - 1]!) === unquoted(right[column - 1]!) ? lengths[row - 1]![column - 1]! + 1 : Math.max(lengths[row - 1]![column]!, lengths[row]![column - 1]!);
    }
  }
  const common = new Set<number>();
  for (let row = left.length, column = right.length; row > 0 && column > 0; ) {
    if (unquoted(left[row - 1]!) === unquoted(right[column - 1]!)) {
      common.add(row - 1);
      row -= 1;
      column -= 1;
    } else if (lengths[row - 1]![column]! >= lengths[row]![column - 1]!) {
      row -= 1;
    } else {
      column -= 1;
    }
  }
  return common;
}

// Long enough to recognise a command, short enough to stay on one line.
const NEW_LINE_LENGTH = 100;

// Quoting a glob that was bare is no change a reader needs to see: words compare without their outer quotes.
const unquoted = (word: string): string => (/^(['"]).*\1$/.test(word) ? word.slice(1, -1) : word);

const shortened = (text: string): string => (text.length > NEW_LINE_LENGTH ? `${text.slice(0, NEW_LINE_LENGTH)}…` : text);

/**
 * A change as lines: the npm script it belongs to, if any, then each run of words removed (`-`) or added (`+`), one
 * per line, cut when it runs long — the run that adds the report's formatter and its options is two hundred
 * characters by itself.
 */
export function describeCommandChange(before: string, after: string, script?: string): string[] {
  const command = after.trim();
  const runs =
    before === ''
      ? [`+ ${command}`]
      : [
          ...runsOnlyIn(wordsOf(before), wordsOf(command)).map((run) => `- ${run}`),
          ...runsOnlyIn(wordsOf(command), wordsOf(before)).map((run) => `+ ${run}`),
        ];
  const lines = runs.map(shortened);
  return script === undefined ? lines : [script, ...lines.map((line) => `  ${line}`)];
}
