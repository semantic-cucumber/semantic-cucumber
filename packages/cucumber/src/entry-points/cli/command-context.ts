import type { MessageKey, Translate } from '../../i18n';
import type { Browser } from '../server/serve';
import type { ProjectsAccess } from '../../workspace/registry/user-registry';
import type { UserSettingsFile } from '../../configuration/user/user-settings';
import type { Console } from './console';
import type { CommandLine } from './command-line/command-line';

export interface CommandContext {
  readonly argv: readonly string[];
  readonly rest: readonly string[];
  readonly command: string;
  /** The line as its command reads it, once checked. */
  readonly line: CommandLine;
  readonly console: Console;
  readonly translate: Translate<MessageKey>;
  readonly browser: Browser;
  readonly settings: UserSettingsFile;
  readonly projects: ProjectsAccess;
}
