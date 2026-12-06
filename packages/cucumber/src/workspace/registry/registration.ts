import { commandOf } from '../../support/arguments';
import { isFlagSet } from '../../configuration/project/environment-flag';

/** Set to anything but empty, `0` or `false`, it keeps every command from writing to the registry. */
export const NO_REGISTRY_VARIABLE = 'SEMANTIC_CUCUMBER_NO_REGISTRY';

/** The commands played on one project; `projects` reads the registry, `link` and `detach` are left out. */
const PROJECT_COMMANDS = new Set([
  'run', 'report', 'check', 'analyse', 'serve', 'model', 'matrix', 'branches',
  'generate', 'init', 'migrate-expressions', 'types', 'attach', 'history',
]);

/** Whether anything may be written to the registry: never under CI, whose machines are thrown away, nor once turned off. */
export function registryAllowed(env: NodeJS.ProcessEnv): boolean {
  return !isFlagSet(env.CI) && !isFlagSet(env[NO_REGISTRY_VARIABLE]);
}

/**
 * Whether a command line registers the project it plays in. Never for a dry run, which promises to write nowhere.
 */
export function registersProject(argv: readonly string[], env: NodeJS.ProcessEnv): boolean {
  if (!registryAllowed(env)) return false;
  if (argv.some((argument) => argument === '--dry-run' || argument === '--help' || argument === '-h')) return false;
  return PROJECT_COMMANDS.has(commandOf(argv));
}
