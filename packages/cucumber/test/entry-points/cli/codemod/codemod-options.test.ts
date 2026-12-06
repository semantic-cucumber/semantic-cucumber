import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine, type OptionSpecification } from '../../../../src/entry-points/cli/command-line/command-line';

const lineOf = (argv: readonly string[], specification: OptionSpecification): CommandLine => {
  const line = readCommandLine(argv, specification);
  if (!(line instanceof CommandLine)) throw new Error(JSON.stringify(line));
  return line;
};

import { CODEMOD_SPECIFICATION, CodemodOptions } from '../../../../src/entry-points/cli/codemod/codemod-options';

describe('the options of attach and detach', () => {
  it('give the root, and whether to write', () => {
    expect(new CodemodOptions(lineOf(['--root', 'r', '--dry-run'], CODEMOD_SPECIFICATION))).toEqual({ root: 'r', dryRun: true });
  });
});
