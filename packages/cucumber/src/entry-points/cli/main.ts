import { loadRunConfig, projectTranslator } from '../../configuration/project/run-config';
import { stackNarrowsTheSuite } from '../../configuration/project/run-stacks';
import { isPartialRun } from '../../configuration/project/run-filter';
import { systemBrowser, type Browser } from '../server/serve';
import { commandOf } from '../../support/arguments';
import { commandLineOf } from './dispatch/command-options';
import { outcomeOf } from './command-outcome';
import type { ExitCode } from './exit-code';
import { Cli } from './dispatch/cli';
import { CLI_COMMANDS } from './dispatch/cli-commands';
import { projectSourcesOf, routeOptionsOf } from './command-line/project-options';
import { RunOptions } from './run/run-options';
import { serveOverStdio } from '../lsp/serve-stdio';
import { launchedBy, projectInPlace, useOf } from '../../workspace/registry/project-in-place';
import { registersProject } from '../../workspace/registry/registration';
import { ProjectRegistry } from '../../workspace/registry/project-registry';
import { isTemporaryFolder } from '../../workspace/registry/temporary-folder';
import { launchOf } from '../../workspace/registry/project-launch';
import { userProjects, type ProjectsAccess } from '../../workspace/registry/user-registry';
import type { UserSettingsFile } from '../../configuration/user/user-settings';
import { userSettingsFile } from '../../configuration/user/user-settings-access';
import type { Console } from './console';
export type { ProjectsAccess } from '../../workspace/registry/user-registry';
export { servesInThisProcess } from '../server/serve-project';
export { resolveIntegrationBase } from '../../configuration/project/integration-base';
export { terminalConsole } from './painted-console';
export { modelFileName } from '../../configuration/project/reports-layout';
export { EXIT_CODE } from './exit-code';
export { exitsOnceDone } from './process-exit';
export type { Console } from './console';

/**
 * Returns an exit code rather than calling `process.exit`, and writes through an injected console: the binary only
 * wires both, and this function is testable without a child process.
 */
export function main(
  argv: readonly string[],
  console: Console,
  browser: Browser = systemBrowser,
  projects: ProjectsAccess = userProjects(),
  settings: UserSettingsFile = userSettingsFile(),
): ExitCode | Promise<ExitCode> {
  // Before anything else: a line written on the standard output would break the protocol's stream.
  if (argv[0] === 'lsp') return serveOverStdio();
  const startedAt = new Date();
  const outcome = outcomeOf(() => dispatch(argv, console, browser, projects, settings), console);
  if (!registersProject(argv, projects.env)) return outcome;
  const record = (): void => recordProjectUse(argv, startedAt, projects, console);
  if (typeof outcome === 'number') {
    record();
    return outcome;
  }
  return outcome.then((code) => {
    record();
    return code;
  });
}

/** Registers the project a command played in. A convenience: whatever goes wrong here never fails the command. */
function recordProjectUse(argv: readonly string[], startedAt: Date, projects: ProjectsAccess, console: Console): void {
  try {
    const read = commandLineOf(argv);
    if (read === undefined || !('line' in read)) return;
    const sources = projectSourcesOf(read.line);
    const project = projectInPlace({ cwd: process.cwd(), root: sources.root, rootGiven: sources.rootGiven, reports: sources.reports });
    if (project === undefined) return;
    if (isTemporaryFolder(project.path, projects.temporaryRoots ?? [])) {
      console.err(projectTranslator(process.cwd(), process.env)('projects.temporaryNotRecorded', { path: project.path }));
      return;
    }
    const command = commandOf(argv);
    const run = read.command === 'run' ? new RunOptions(read.line) : undefined;
    const partial = run !== undefined && (isPartialRun(run.targets, run.tags) || stackNarrowsTheSuite(loadRunConfig(process.cwd()), run.stack, run.allScenarios));
    const use = useOf(project, command, startedAt, new Date(), partial);
    const launch = launchOf(process.cwd(), { ...sources, ...routeOptionsOf(read.line) });
    const registry = new ProjectRegistry(projects.file);
    if (registry.isNewer()) console.err(projectTranslator(process.cwd(), process.env)('projects.registryNewer'));
    else registry.record(launchedBy(use, launch, partial));
  } catch {
    // The registry stays as it was; the next command records again.
  }
}

function dispatch(
  argv: readonly string[],
  console: Console,
  browser: Browser,
  projects: ProjectsAccess,
  settings: UserSettingsFile,
): ExitCode | Promise<ExitCode> {
  const translate = projectTranslator(process.cwd(), process.env);
  const projectHere = () => projectInPlace({ cwd: process.cwd(), root: process.cwd(), rootGiven: false }) !== undefined;
  return new Cli(CLI_COMMANDS).play(argv, { console, translate, browser, settings, projects, projectHere });
}
