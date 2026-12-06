import { ATTACH_COMMAND, DETACH_COMMAND } from '../codemod/codemod-cli-commands';
import { ANALYSE_COMMAND, BRANCHES_COMMAND, CHECK_COMMAND, MATRIX_COMMAND } from '../check/check-cli-commands';
import { CONFIG_COMMAND, HOLES_COMMAND, PROJECTS_COMMAND, SERVER_COMMAND } from '../commands/machine-cli-commands';
import { ENV_COMMAND, HISTORY_COMMAND, MIGRATE_EXPRESSIONS_COMMAND, TYPES_COMMAND } from '../commands/project-cli-commands';
import { GENERATE_COMMAND, INIT_COMMAND } from '../generate/generate-cli-commands';
import { LINK_COMMAND, MODEL_COMMAND, REPORT_COMMAND, SERVE_COMMAND } from '../report/report-cli-commands';
import { RUN_COMMAND } from '../run/run-cli-command';
import type { CliCommand } from './cli-command';

// In the order of the help, the commands it leaves to maintainers last: the order every list of commands is said in.
export const CLI_COMMANDS: readonly CliCommand<unknown>[] = [
  INIT_COMMAND,
  RUN_COMMAND,
  CHECK_COMMAND,
  REPORT_COMMAND,
  GENERATE_COMMAND,
  PROJECTS_COMMAND,
  HISTORY_COMMAND,
  CONFIG_COMMAND,
  HOLES_COMMAND,
  SERVER_COMMAND,
  ENV_COMMAND,
  MIGRATE_EXPRESSIONS_COMMAND,
  ANALYSE_COMMAND,
  SERVE_COMMAND,
  MODEL_COMMAND,
  LINK_COMMAND,
  MATRIX_COMMAND,
  BRANCHES_COMMAND,
  TYPES_COMMAND,
  ATTACH_COMMAND,
  DETACH_COMMAND,
];
