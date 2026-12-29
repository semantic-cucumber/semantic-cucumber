import { EXIT_CODE, type ExitCode } from '../exit-code';
import { applyMigration, planMigration, type Direction } from './migration';
import { detachRefusal, migrationPlanText } from './migration-output';
import { CommandContext } from '../command-context';
import type { CodemodOptions } from './codemod-options';

export function runMigrationCommand(options: CodemodOptions, { console, translate }: CommandContext, command: Direction): ExitCode {
  if (command === 'detach') {
    const refusal = detachRefusal(options.root, translate);
    if (refusal !== undefined) {
      console.err(refusal);
      return EXIT_CODE.refused;
    }
  }

  const plan = options.dryRun
    ? planMigration(command, { root: options.root })
    : applyMigration(command, { root: options.root });

  console.out(migrationPlanText(plan, options.dryRun, translate));
  return 0;
}
