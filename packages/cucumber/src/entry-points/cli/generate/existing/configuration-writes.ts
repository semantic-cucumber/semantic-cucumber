import fs from 'node:fs';
import path from 'node:path';
import { declaredReportDestination, loadFlagOf, withSemanticsFirst, type LoadFlag } from './cucumber-configuration';
import type { MessageKey } from '../../../../i18n';
import type { CucumberCommand } from './suite-detection';

/** A file `init --existing` writes, with what it held before when it changes one. */
export interface ExistingWrite {
  readonly file: string;
  readonly content: string;
  /** A line before and after; `script` names the npm script the line is the command of, `said` what the line added is for. */
  readonly changes: readonly { readonly before: string; readonly after: string; readonly script?: string; readonly said?: MessageKey }[];
}

/** What the suite's configuration files become, and how each command then loads `semantics/`. */
export interface ConfigurationPlan {
  readonly writes: readonly ExistingWrite[];
  /** The command-line flag a command still needs: only when its configuration could not be edited. */
  readonly commandFlag: (command: CucumberCommand) => LoadFlag | undefined;
  /** The configurations whose support paths are computed, not written: `semantics/` comes after the steps there. */
  readonly notEdited: readonly string[];
  readonly reportDestination: (command: CucumberCommand) => string | undefined;
}

export function planConfigurations(projectRoot: string, commands: readonly CucumberCommand[], semanticsGlob: string): ConfigurationPlan {
  const files = [...new Set(commands.flatMap((command) => (command.configurationFile === undefined ? [] : [command.configurationFile])))];
  const writes: ExistingWrite[] = [];
  const fallbackFlags = new Map<string, LoadFlag>();
  const reportDestinations = new Map<string, string>();

  for (const file of files) {
    const source = fs.readFileSync(path.join(projectRoot, file), 'utf8');
    const destination = declaredReportDestination(source);
    if (destination !== undefined) reportDestinations.set(file, destination);
    const edited = withSemanticsFirst(source, semanticsGlob);
    if (edited === undefined) fallbackFlags.set(file, loadFlagOf(source));
    else if (edited !== source) writes.push({ file: path.join(projectRoot, file), content: edited, changes: [{ before: '', after: `'${semanticsGlob}'`, said: 'existing.writes.firstSupportFile' }] });
  }

  return {
    writes,
    commandFlag: (command) => (command.configurationFile === undefined ? undefined : fallbackFlags.get(command.configurationFile)),
    notEdited: [...fallbackFlags.keys()],
    reportDestination: (command) => (command.configurationFile === undefined ? undefined : reportDestinations.get(command.configurationFile)),
  };
}
