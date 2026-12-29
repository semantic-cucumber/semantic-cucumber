import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { OptionSpecification } from '../command-line/command-line';
import type { MessageKey, Translate } from '../../../i18n';
import type { EnvironmentSession, EnvironmentSessionFile } from '../environment/environment-session';

export const ENV_SPECIFICATION: OptionSpecification = { flags: ['--foreground'], values: [] };

export interface EnvCommandConsole {
  out(line: string): void;
  err(line: string): void;
}

export interface EnvCommandDependencies {
  readonly translate: Translate<MessageKey>;
  readonly sessions: EnvironmentSessionFile;
  /** The project here, as a session records it. */
  readonly project: string;
  stop(session: EnvironmentSession): Promise<unknown>;
  /** The detached watcher's loop: what `env watch --foreground` runs. */
  watch(): Promise<unknown>;
}

/** `semantic-cucumber env down`: stops at once the environment `run --reuse-env` kept for this project. */
export async function runEnvironmentCommand(argv: readonly string[], console: EnvCommandConsole, dependencies: EnvCommandDependencies): Promise<ExitCode> {
  const { translate } = dependencies;
  if (argv[0] === 'watch' && argv.includes('--foreground')) {
    await dependencies.watch();
    return 0;
  }
  if (argv[0] !== 'down') {
    console.err(translate('env.unknownSubcommand', { subcommand: argv[0] ?? '' }));
    return EXIT_CODE.refused;
  }
  const session = dependencies.sessions.read();
  if (session === undefined) {
    console.out(translate('env.noneKept'));
    return 0;
  }
  if (session.project !== dependencies.project) {
    console.out(translate('env.keptForAnother', { project: session.project }));
    return 0;
  }
  await dependencies.stop(session);
  dependencies.sessions.clear();
  console.out(translate('env.stopped'));
  return 0;
}
