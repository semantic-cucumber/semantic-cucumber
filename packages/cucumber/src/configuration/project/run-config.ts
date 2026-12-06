import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, LOCALE_ENVIRONMENT_VARIABLE, createTranslator, resolveLocale, type Locale, type MessageKey, type Translate } from '../../i18n';
import { userSettings } from '../user/user-settings-access';
import type { StackSettings } from './run-stacks';
import type { WayPlan } from './way-variants';

/** A backend's address of its own: where the library mocks it, and the variable that hands it to the application. */
export interface MountPointConfig {
  /** A path under the mock server of `withApi` (`/catalog`), or another mock server (`http://localhost:9092`). */
  readonly at: string;
  /** The mock server as the application reaches it, when not as the tests do (a container's network). */
  readonly seenByApp?: string;
  /** The application's variable the library sets to this address, for `env.up` and `env.start`. */
  readonly overrides?: string;
}

/** `mocks` of `semantic-cucumber.json`: the mock servers, as the application reaches them, and each backend's mount point. */
export interface MocksConfig {
  readonly seenByApp?: string;
  readonly mountPoints?: Readonly<Record<string, MountPointConfig>>;
}

/** By backend, where each mount point puts its mocks: what the library and the analysis read. */
export function mountPointsOf(config: RunFileConfig): Record<string, string> {
  return Object.fromEntries(Object.entries(config.mocks?.mountPoints ?? {}).map(([backend, { at }]) => [backend, at]));
}

/** The environment a corpus declares for a turnkey run. */
export interface RunEnv {
  readonly up?: string;
  /** A command that keeps running for the whole run — a dev server — stopped at the end with what it started. */
  readonly start?: string;
  readonly down?: string;
  readonly health?: string;
  readonly healthTimeoutSeconds?: number;
  readonly vars?: Record<string, string>;
}

/**
 * `semantic-cucumber.json`: where the integration tests live, and how to raise their environment —
 * and, with `stacks`, on which engines.
 */
export interface RunFileConfig extends StackSettings {
  readonly root?: string;
  readonly reports?: string;
  readonly env?: RunEnv;
  readonly mocks?: MocksConfig;
  /**
   * The sequence NDJSON the instrumented SUT writes, relative to the cwd. Declared, `run`
   * hands it to the formatter and purges it first, so the sequence view shows this run only.
   */
  readonly sequenceTrace?: string;
  /** What the ways of doing prove: `coverage` (default) or `exhaustive`. */
  readonly ways?: WayPlan;
  /** The language of what the library writes: `en` (default) or `fr`. */
  readonly locale?: string;
  /** The application the project belongs to: the server lists the projects of one name together. */
  readonly application?: string;
  /** The repository the project's results are shared in: its application's, or its own. */
  readonly hub?: string;
  /** The route inventory of the service: a tsoa `routes.ts`, an OpenAPI document, relative to this file, or the URL the application serves it at. */
  readonly httpRoutes?: string;
  /** What is watched that no view declares: tables to ignore, or the tables' watch turned off. */
  readonly watchUndeclared?: WatchUndeclaredSettings;
  /** Names whose value the run masks beyond its own rule (`mask`), or shows though the rule masks them for the name alone (`show`). */
  readonly secrets?: { readonly mask?: readonly string[]; readonly show?: readonly string[] };
  /** The API tags of each domain of features/, where its name is not the tag's. */
  readonly domainTags?: Readonly<Record<string, readonly string[]>>;
}

/** Reads `semantic-cucumber.json` in `cwd` — `{}` when absent. */
export function loadRunConfig(cwd: string): RunFileConfig {
  const file = path.resolve(cwd, 'semantic-cucumber.json');
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8')) as RunFileConfig;
}

/** The language the user reads in: the variable, their own settings, the project's default, English. */
export function projectLocale(cwd: string, environment: NodeJS.ProcessEnv, preferred: string | undefined = userSettings().locale): Locale {
  return resolveLocale({ configured: loadRunConfig(cwd).locale, preferred, environment: environment[LOCALE_ENVIRONMENT_VARIABLE] });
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

/** `watchUndeclared` in `semantic-cucumber.json`. */
export interface WatchUndeclaredSettings {
  /** Table names, `*` matching any run of characters: technical tables that move at every write. */
  readonly ignore?: readonly string[];
  /** `false` turns the watch of undeclared tables off. */
  readonly tables?: boolean;
}
