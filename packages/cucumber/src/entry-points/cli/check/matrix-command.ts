import { EXIT_CODE, type ExitCode } from '../exit-code';
import { check } from '../../../model/check';
import { buildBranches, formatBranches } from '../../../model/branches';
import { buildMatrix, formatMatrix } from '../../../model/judgements/project/matrix';
import { integrationRootOf, nothingAnalysed } from '../options';
import type { MatrixOptions } from './check-options';
import { CommandContext } from '../command-context';

export function runMatrixCommand({ sources }: MatrixOptions, { command, console, translate }: CommandContext): ExitCode {
  const result = check({ root: integrationRootOf(sources), features: sources.features, steps: sources.steps });

  if (result.featureFiles === 0) {
    console.err(nothingAnalysed(command, sources, translate));
    return EXIT_CODE.nothingToTest;
  }

  console.out(
    command === 'matrix'
      ? formatMatrix(buildMatrix(result.models), translate)
      : formatBranches(buildBranches(result.models), translate),
  );
  return 0;
}
