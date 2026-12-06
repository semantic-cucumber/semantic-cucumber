import { describe, expect, it } from 'vitest';
import { CommandLine, readCommandLine, type OptionSpecification } from '../../../../src/entry-points/cli/command-line/command-line';

const lineOf = (argv: readonly string[], specification: OptionSpecification): CommandLine => {
  const line = readCommandLine(argv, specification);
  if (!(line instanceof CommandLine)) throw new Error(JSON.stringify(line));
  return line;
};

import { CHECK_SPECIFICATION, CheckOptions, MATRIX_SPECIFICATION, MatrixOptions } from '../../../../src/entry-points/cli/check/check-options';

describe('the options of check and matrix', () => {
  it('check: where the project is, and whether it is strict', () => {
    expect(new CheckOptions(lineOf(['--root', 'test/it', '--strict', '--reports', 'out'], CHECK_SPECIFICATION))).toMatchObject({ sources: { root: 'test/it', rootGiven: true, reports: 'out' }, strict: true });
  });

  it('matrix: where the project is', () => {
    expect(new MatrixOptions(lineOf(['--features', 'f'], MATRIX_SPECIFICATION)).sources).toMatchObject({ features: 'f', rootGiven: false });
  });
});
