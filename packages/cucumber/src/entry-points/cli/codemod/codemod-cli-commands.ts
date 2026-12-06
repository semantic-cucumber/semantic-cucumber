import { onlyForm, type CliCommand } from '../dispatch/cli-command';
import { CODEMOD_SPECIFICATION, CodemodOptions } from './codemod-options';
import { runMigrationCommand } from './migration-command';

function codemodCommand(name: 'attach' | 'detach'): CliCommand<CodemodOptions> {
  return {
    name,
    forms: onlyForm(name, CODEMOD_SPECIFICATION),
    parse: (line) => new CodemodOptions(line),
    execute: (options, context) => runMigrationCommand(options, context, name),
  };
}

export const ATTACH_COMMAND = codemodCommand('attach');
export const DETACH_COMMAND = codemodCommand('detach');
