import { CONFIGURATION_FILE } from './schema/configuration-file';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, LOCALE_ENVIRONMENT_VARIABLE, createTranslator, resolveLocale, type Locale, type MessageKey, type Translate } from '../../i18n';
import { parsedJson } from '../../support/failures/refused-input';
import { userSettings } from '../user/user-settings-access';
import { MistypedConfiguration, mistypedValues, unknownKeys } from './schema/configuration-problems';
import type { RunFileConfig } from './schema/run-config-schema';

export type { RunFileConfig };

/** `mocks` of `semantic-cucumber.json`: the mock servers, as the application reaches them, and each backend's mount point. */
export type MocksConfig = NonNullable<RunFileConfig['mocks']>;

/** The environment a corpus declares for a turnkey run. */
export type RunEnv = NonNullable<RunFileConfig['env']>;

/** What is watched that no view declares: tables to ignore, or the tables' watch turned off. */
export type WatchUndeclaredSettings = NonNullable<RunFileConfig['watchUndeclared']>;

/** By backend, where each mount point puts its mocks: what the library and the analysis read. */
export function mountPointsOf(config: RunFileConfig): Record<string, string> {
  return Object.fromEntries(Object.entries(config.mocks?.mountPoints ?? {}).map(([backend, { at }]) => [backend, at]));
}

/** Reads `semantic-cucumber.json` in `cwd` — `{}` when absent. A required key left out is refused where it is read, with its remedy. */
export function loadRunConfig(cwd: string): RunFileConfig {
  const configuration = writtenConfiguration(cwd);
  const mistyped = mistypedValues(configuration);
  if (mistyped.length > 0) throw new MistypedConfiguration(mistyped);
  return configuration as RunFileConfig;
}

/** For what must answer over a file being edited, the editor, the help and the server's pages: a wrong value is left out. */
export function usableRunConfig(cwd: string): RunFileConfig {
  const configuration = readableConfiguration(cwd);
  const mistyped = mistypedValues(configuration);
  if (mistyped.some(({ path }) => path.length === 0)) return {};
  // From the last: an item taken out of a list moves those after it.
  for (const { path } of [...mistyped].reverse()) removeAt(configuration, path);
  return configuration as RunFileConfig;
}

function removeAt(configuration: unknown, path: readonly string[]): void {
  const held = path.slice(0, -1).reduce((holder, key) => (holder as Record<string, unknown>)[key], configuration);
  const last = path[path.length - 1]!;
  if (Array.isArray(held)) held.splice(Number(last), 1);
  else delete (held as Record<string, unknown>)[last];
}

/** Whether a tolerant reading leaves this key out though the file may well write it: broken, no object, or the key of another type. */
export function configurationHides(cwd: string, key: keyof RunFileConfig): boolean {
  return mistypedValues(readableConfiguration(cwd)).some(({ path }) => path.length === 0 || (path.length === 1 && path[0] === key));
}

export function unknownConfigurationKeys(cwd: string): ReturnType<typeof unknownKeys> {
  return unknownKeys(readableConfiguration(cwd));
}

function readableConfiguration(cwd: string): unknown {
  try {
    return writtenConfiguration(cwd);
  } catch {
    return undefined;
  }
}

function writtenConfiguration(cwd: string): unknown {
  const file = path.resolve(cwd, CONFIGURATION_FILE);
  return fs.existsSync(file) ? parsedJson(fs.readFileSync(file, 'utf8'), file) : {};
}

/** The language the user reads in: the variable, their own settings, the project's default, English. */
export function projectLocale(cwd: string, environment: NodeJS.ProcessEnv, preferred: string | undefined = userSettings().locale): Locale {
  return resolveLocale({ configured: usableRunConfig(cwd).locale, preferred, environment: environment[LOCALE_ENVIRONMENT_VARIABLE] });
}

/** The language of what belongs to no project — the server's own pages: the variable, else the user's. */
export function userLocale(environment: NodeJS.ProcessEnv, preferred: string | undefined = userSettings().locale): Locale {
  return resolveLocale({ preferred, environment: environment[LOCALE_ENVIRONMENT_VARIABLE] });
}

/** What the library writes to the console, in the project's language. */
export function projectTranslator(cwd: string, environment: NodeJS.ProcessEnv): Translate<MessageKey> {
  const locale = projectLocale(cwd, environment);
  return createTranslator(CATALOGS[locale], locale);
}
