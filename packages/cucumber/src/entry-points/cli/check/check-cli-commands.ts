import { onlyForm, type CliCommand, type CommandHelp } from '../dispatch/cli-command';
import { FEATURES, REPORTS_READ, ROOT_OF_TESTS, STEPS } from '../help/shared-options';
import { runCheckCommand } from './check-command';
import { CHECK_SPECIFICATION, CheckOptions, MATRIX_SPECIFICATION, MatrixOptions } from './check-options';
import { runMatrixCommand } from './matrix-command';

const CHECK_HELP: CommandHelp = {
  group: 'play',
  summary: 'cli.help.check.summary',
  usage: 'cli.help.check.usage',
  description: 'cli.help.check.description',
  sections: [{ options: [{ synopsis: '--strict', role: 'cli.help.check.strict' }, ROOT_OF_TESTS, FEATURES, STEPS, REPORTS_READ] }],
};

function checkCommand(name: string, help?: CommandHelp): CliCommand<CheckOptions> {
  return { name, forms: onlyForm(name, CHECK_SPECIFICATION), ...(help === undefined ? {} : { help }), parse: (line) => new CheckOptions(line), reportsConfigurationProblems: true, execute: runCheckCommand };
}

function matrixCommand(name: string): CliCommand<MatrixOptions> {
  return { name, forms: onlyForm(name, MATRIX_SPECIFICATION), parse: (line) => new MatrixOptions(line), execute: runMatrixCommand };
}

export const CHECK_COMMAND = checkCommand('check', CHECK_HELP);
export const ANALYSE_COMMAND = checkCommand('analyse');
export const MATRIX_COMMAND = matrixCommand('matrix');
export const BRANCHES_COMMAND = matrixCommand('branches');
