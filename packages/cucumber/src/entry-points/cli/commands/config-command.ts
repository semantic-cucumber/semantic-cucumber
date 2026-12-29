import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { OptionSpecification } from '../command-line/command-line';
import { LOCALE_ENVIRONMENT_VARIABLE, type MessageKey, type Translate } from '../../../i18n';
import { describeProblem } from '../../../configuration/user/settings-problems';
import { DEFAULT_PORT, SETTING_KEYS, type SettingKey, type UserSettingsFile } from '../../../configuration/user/user-settings';

// `--unset` is the value `config <key> --unset` writes, which clears the key.
export const CONFIG_SPECIFICATION: OptionSpecification = { flags: ['--unset'], values: [] };

export { describeProblem } from '../../../configuration/user/settings-problems';

interface ConfigConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface ConfigDependencies {
  readonly settings: UserSettingsFile;
  readonly env: NodeJS.ProcessEnv;
  readonly translate: Translate<MessageKey>;
}

/** `semantic-cucumber config [<key> <value> | <key> --unset]`: the user's settings, and where they come from. */
export function runConfig(argv: readonly string[], console: ConfigConsole, dependencies: ConfigDependencies): ExitCode {
  const [key, value] = argv;
  if (key === undefined) return showSettings(console, dependencies);
  if (value === undefined) {
    console.err(dependencies.translate('config.usage'));
    return EXIT_CODE.refused;
  }
  const problem = dependencies.settings.write(key, value === '--unset' ? undefined : value);
  if (problem !== undefined) {
    console.err(describeProblem(problem, dependencies.translate));
    return EXIT_CODE.refused;
  }
  console.out(
    value === '--unset'
      ? dependencies.translate('config.unset', { key, file: dependencies.settings.file })
      : dependencies.translate('config.written', { key, value, file: dependencies.settings.file }),
  );
  return 0;
}

function showSettings(console: ConfigConsole, { settings, env, translate }: ConfigDependencies): ExitCode {
  const reading = settings.read();
  const lines = SETTING_KEYS.map((key) => `  ${key.padEnd(8)}${describeValue(key, reading.settings, env, translate)}`);
  console.out([translate('config.title'), ...lines, '', translate('config.where', { file: settings.file })].join('\n'));
  for (const problem of reading.problems) console.err(describeProblem(problem, translate));
  return 0;
}

function describeValue(key: SettingKey, settings: { readonly locale?: string; readonly port?: number }, env: NodeJS.ProcessEnv, translate: Translate<MessageKey>): string {
  if (key === 'locale') {
    const overridden = env[LOCALE_ENVIRONMENT_VARIABLE];
    if (overridden !== undefined && overridden.trim() !== '') return translate('config.fromVariable', { value: overridden, variable: LOCALE_ENVIRONMENT_VARIABLE });
    return settings.locale === undefined ? translate('config.localeUnset') : translate('config.fromFile', { value: settings.locale });
  }
  // A port is a number written as is, not a quantity: 4242, never 4,242.
  return settings.port === undefined ? translate('config.byDefault', { value: String(DEFAULT_PORT) }) : translate('config.fromFile', { value: String(settings.port) });
}
