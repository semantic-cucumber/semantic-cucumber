import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine, type OptionSpecification } from '../../../../src/entry-points/cli/command-line/command-line';

const lineOf = (argv: readonly string[], specification: OptionSpecification): CommandLine => {
  const line = readCommandLine(argv, specification);
  if (!(line instanceof CommandLine)) throw new Error(JSON.stringify(line));
  return line;
};

import { BACKFILL_SPECIFICATION, HistoryOptions } from '../../../../src/entry-points/cli/commands/history-options';

describe('the options of history backfill', () => {
  it('give where the project and its routes are, and since when', () => {
    expect(new HistoryOptions(lineOf(['--since', '30', '--http-exclude', '/x'], BACKFILL_SPECIFICATION))).toMatchObject({ since: '30', routes: { httpExclude: '/x' } });
  });
});
