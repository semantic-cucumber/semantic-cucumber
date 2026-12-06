import { applyMigration, planMigration, type Direction } from './migration';
import { detachRefusal, migrationPlanText } from './migration-output';
import { CommandContext } from '../command-context';
import type { CodemodOptions } from './codemod-options';

export function runMigrationCommand(options: CodemodOptions, { console, translate }: CommandContext, command: Direction): number {
  if (command === 'detach') {
    const refusal = detachRefusal(options.root, translate);
    if (refusal !== undefined) {
      console.err(refusal);
      return 1;
    }
  }

  const plan = options.dryRun
    ? planMigration(command, { root: options.root })
    : applyMigration(command, { root: options.root });

  console.out(migrationPlanText(plan, options.dryRun, translate));
  if (command === 'attach' && !options.dryRun && plan.files.length > 0) console.out(`\n${translate('cli.diagnosticsHint')}`);
  return 0;
}
