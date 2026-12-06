import type { CommandLine, OptionSpecification } from './command-line';

export interface ProjectSources {
  readonly root: string;
  /** Otherwise the `run` config may provide the root. */
  readonly rootGiven: boolean;
  readonly features?: string;
  readonly steps?: string;
  readonly reports?: string;
}

export interface RouteOptions {
  /** tsoa routes or OpenAPI, for the HTTP coverage. */
  readonly httpRoutes?: string;
  /** Comma-separated. */
  readonly httpExclude?: string;
}

export const ROOT: OptionSpecification = { flags: [], values: ['--root'] };
export const ANALYSED_SOURCES: OptionSpecification = { flags: [], values: ['--features', '--steps'] };
export const REPORTS: OptionSpecification = { flags: [], values: ['--reports'] };
export const ROUTES: OptionSpecification = { flags: [], values: ['--http-routes', '--http-exclude'] };

export function combined(...parts: readonly OptionSpecification[]): OptionSpecification {
  return {
    flags: parts.flatMap((part) => part.flags),
    values: parts.flatMap((part) => part.values),
    companions: Object.assign({}, ...parts.map((part) => part.companions ?? {})) as Record<string, string>,
  };
}

export function projectSourcesOf(line: CommandLine): ProjectSources {
  const root = line.value('--root');
  return { root: root ?? process.cwd(), rootGiven: root !== undefined, features: line.value('--features'), steps: line.value('--steps'), reports: line.value('--reports') };
}

export function routeOptionsOf(line: CommandLine): RouteOptions {
  return { httpRoutes: line.value('--http-routes'), httpExclude: line.value('--http-exclude') };
}
