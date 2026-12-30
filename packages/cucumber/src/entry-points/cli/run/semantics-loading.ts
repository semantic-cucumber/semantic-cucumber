import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { withSemanticsLoaded } from '../generate/existing/command-patch';
import { splitAtCucumber } from '../generate/existing/cucumber-command-line';
import { projectRootOf } from '../../../support/project-root';
import { SEMANTICS_GLOB, SEMANTICS_GLOB_WITH_TESTS } from '../../../configuration/project/semantics-glob';
import { projectCucumberCommands, type CucumberCommand } from '../generate/existing/suite-detection';

/** A Cucumber command that loads `semantics/` wrongly, and what to change. */
export interface UnloadedSemantics {
  readonly command: CucumberCommand;
  /** The command with `semantics/` loaded, or the configuration file to edit when the command names no steps. */
  readonly remedy: { readonly command: string } | { readonly configurationFile: string };
}

/**
 * The commands of the project that would run the steps without `semantics/`: a script added after
 * `init --existing`, a CI job it did not see. Their steps fail to compile on a message about types, long
 * before anything says which command forgot what.
 */
export function commandsWithoutSemantics(testsRoot: string): UnloadedSemantics[] {
  if (!fs.existsSync(path.join(testsRoot, 'semantics'))) return [];
  const projectRoot = projectRootOf(testsRoot);
  if (projectRoot === undefined) return [];
  const glob = `${path.relative(projectRoot, testsRoot).split(path.sep).join('/') || '.'}/${SEMANTICS_GLOB}`;

  return projectCucumberCommands(projectRoot)
    .filter((command) => loadsSteps(command) && !loadsSemantics(projectRoot, command))
    .map((command) => ({ command, remedy: remedyOf(command, glob) }));
}

export function unloadedSemanticsWarning(testsRoot: string, translate: Translate<MessageKey>): string | undefined {
  return warningOf(commandsWithoutSemantics(testsRoot), 'check.semanticsUnloaded', 'check.semanticsUnloadedConfiguration', translate);
}

/**
 * The commands of the project that load every file of `semantics/` while a test file lives there: an
 * engine's contract test, which Cucumber would load outside Vitest, failing the run before any scenario.
 */
export function commandsLoadingTests(testsRoot: string): UnloadedSemantics[] {
  if (!holdsTestFiles(path.join(testsRoot, 'semantics'))) return [];
  const projectRoot = projectRootOf(testsRoot);
  if (projectRoot === undefined) return [];

  return projectCucumberCommands(projectRoot)
    .filter((command) => readsCommandOrConfiguration(projectRoot, command).includes(SEMANTICS_GLOB_WITH_TESTS))
    .map((command) => ({
      command,
      remedy: command.command.includes(SEMANTICS_GLOB_WITH_TESTS)
        ? { command: command.command.split(SEMANTICS_GLOB_WITH_TESTS).join(SEMANTICS_GLOB) }
        : { configurationFile: command.configurationFile ?? command.file },
    }));
}

export function testsLoadedWarning(testsRoot: string, translate: Translate<MessageKey>): string | undefined {
  return warningOf(commandsLoadingTests(testsRoot), 'check.semanticsLoadsTests', 'check.semanticsLoadsTestsConfiguration', translate);
}

function warningOf(found: readonly UnloadedSemantics[], heading: MessageKey, configurationRemedy: MessageKey, translate: Translate<MessageKey>): string | undefined {
  if (found.length === 0) return undefined;
  return [
    translate(heading, { count: found.length }),
    ...found.flatMap(({ command, remedy }) => [
      `  ${command.script === undefined ? command.file : `npm run ${command.script}`}: ${command.command.trim()}`,
      `    → ${'command' in remedy ? remedy.command.trim() : translate(configurationRemedy, { file: remedy.configurationFile })}`,
    ]),
  ].join('\n');
}

function holdsTestFiles(folder: string): boolean {
  try {
    return fs.readdirSync(folder, { recursive: true }).some((file) => /\.test\.ts$/.test(String(file)));
  } catch {
    return false;
  }
}

function readsCommandOrConfiguration(projectRoot: string, command: CucumberCommand): string {
  if (command.configurationFile === undefined) return command.command;
  try {
    return `${command.command}\n${fs.readFileSync(path.join(projectRoot, command.configurationFile), 'utf8')}`;
  } catch {
    return command.command;
  }
}

// Read among Cucumber's own options: node's `--import tsx`, before them, loads no steps, nor does the command that follows.
function loadsSteps({ command, configurationFile }: CucumberCommand): boolean {
  const options = splitAtCucumber(command)?.options ?? command;
  return /--(?:require|import)(?:\s|=)/.test(options) || configurationFile !== undefined;
}

function loadsSemantics(projectRoot: string, command: CucumberCommand): boolean {
  return readsCommandOrConfiguration(projectRoot, command).includes('semantics/');
}

function remedyOf(command: CucumberCommand, glob: string): UnloadedSemantics['remedy'] {
  const patched = withSemanticsLoaded(command.command, glob, undefined, command.file === 'package.json' ? 'portable' : 'posix');
  if (patched !== command.command) return { command: patched };
  return { configurationFile: command.configurationFile ?? command.file };
}
