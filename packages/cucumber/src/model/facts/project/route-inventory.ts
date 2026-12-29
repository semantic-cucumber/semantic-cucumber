import { RefusedInput, parsedJson } from '../../../support/failures/refused-input';
import * as fs from 'node:fs';
import { ReportsLayout, SERVED_ROUTES_FILE } from '../../../configuration/project/reports-layout';
import * as path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { parse as parseYaml } from 'yaml';
import { usableRunConfig } from '../../../configuration/project/run-config';
import { projectRootOf } from '../../../support/project-root';
import type { HttpRoute } from '../../../analysis/declarations/actions';
import { withOpenApiTags } from './domain-tags';
import { readOpenApiRoutes, readTsoaRoutes } from '../../judgements/project/coverage/http-coverage';
import type { LocatedDocument, ReferencedDocuments } from './openapi-references';
import type { HttpRoutesInput } from '../../judgements/project/route-reading';

/**
 * The files a project usually keeps its routes in, the router first: an OpenAPI document may leave out the routes it
 * hides, the router the service runs may not.
 */
const USUAL_ROUTE_SOURCES = [
  'src/routes.ts',
  ...['', 'docs/'].flatMap((folder) =>
    ['openapi', 'swagger'].flatMap((name) => ['json', 'yaml', 'yml'].map((extension) => `${folder}${name}.${extension}`)),
  ),
  'dist/swagger.json',
];

// A file found under a usual name is not declared: a front's openapi.json is the contract of the back it calls.
export function declaredRoutesSourceOf(cwd: string, option?: string): string | undefined {
  if (servedRoutesUrlOf(cwd, option) !== undefined) return servedRoutesFileOf(cwd);
  if (option !== undefined) return path.resolve(option);
  const declared = usableRunConfig(cwd).httpRoutes;
  return declared === undefined ? undefined : path.resolve(cwd, declared);
}

/**
 * Where a project's route inventory is read: the option given on the command line, else
 * `httpRoutes` of its `semantic-cucumber.json` (relative to that file), else the first usual file at the root of the
 * project that gives routes — the integration tests live in a folder of their own, the service's code does not. A
 * usual file that gives none is still returned, so that it can be named. Declared once, read the same by `run`,
 * `report`, the server and the formatter.
 */
export function routesSourceOf(cwd: string, root: string, option?: string): string {
  const declared = declaredRoutesSourceOf(cwd, option);
  if (declared !== undefined) return declared;
  const project = projectRootOf(root) ?? root;
  const present = USUAL_ROUTE_SOURCES.map((name) => path.join(project, name)).filter((source) => fs.existsSync(source));
  return present.find((source) => (routesIn(source)?.length ?? 0) > 0) ?? present[0] ?? path.join(project, 'src/routes.ts');
}

/**
 * The API a project declares, read from its sources as `run` reads them: the server's own reading when a frozen model
 * lacks it. None when the project declares no routes.
 */
export function declaredRoutesOf(projectPath: string): readonly HttpRoute[] | undefined {
  const root = path.resolve(projectPath, usableRunConfig(projectPath).root ?? '.');
  return httpRoutesFrom(routesSourceOf(projectPath, root))?.routes;
}

/** Where the routes served at a URL are kept: the report and the server read them once the application is stopped. */

interface ServedRoutes {
  readonly url: string;
  readonly document: string;
  /** Where the document was read once the redirections were followed. */
  readonly documentUrl: string;
}

export type ServedRoutesOutcome =
  | { readonly status: 'none' }
  | { readonly status: 'read'; readonly url: string; readonly routes: number }
  | { readonly status: 'failed'; readonly url: string; readonly reason: string; readonly kept: boolean };

/**
 * Reads the OpenAPI document the running application serves, when the inventory is a URL: any language and
 * any framework that serves its document gets a route coverage, the one of the code that runs. One request, bounded,
 * never thrown: a run is not stopped for its coverage.
 */
export async function fetchServedRoutes(cwd: string, option?: string, timeoutMilliseconds = 10_000): Promise<ServedRoutesOutcome> {
  const url = servedRoutesUrlOf(cwd, option);
  if (url === undefined) return { status: 'none' };
  const file = servedRoutesFileOf(cwd);
  const failed = (reason: string): ServedRoutesOutcome => ({ status: 'failed', url, reason, kept: fs.existsSync(file) });
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMilliseconds) });
    if (!response.ok) return failed(`HTTP ${response.status}`);
    const document = await response.text();
    const parsed = openApiDocumentIn(document, url);
    if (parsed === undefined) return failed('not an OpenAPI document');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const documentUrl = originAndPathOf(response.url);
    fs.writeFileSync(file, JSON.stringify({ url, document, documentUrl } satisfies ServedRoutes));
    return { status: 'read', url, routes: readOpenApiRoutes(parsed, documentUrl).length };
  } catch (error) {
    return failed(reasonOf(error));
  }
}

// The file is kept with the reports, which a CI publishes: a redirection may have added a token to the query.
function originAndPathOf(url: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
}

/** Said when the served routes could not be read; their count is said with the inventory, by `routeSourceNotice`. */
export function servedRoutesNotice(outcome: ServedRoutesOutcome, translate: Translate<MessageKey>): string | undefined {
  if (outcome.status !== 'failed') return undefined;
  return translate(outcome.kept ? 'run.routesFetchFailedKept' : 'run.routesFetchFailed', { url: outcome.url, reason: outcome.reason });
}

function servedRoutesUrlOf(cwd: string, option: string | undefined): string | undefined {
  const declared = option ?? usableRunConfig(cwd).httpRoutes;
  return declared !== undefined && /^https?:\/\//.test(declared) ? declared : undefined;
}

function servedRoutesFileOf(cwd: string): string {
  return path.join(ReportsLayout.ofSuite(cwd, usableRunConfig(cwd).reports).folder, SERVED_ROUTES_FILE);
}

function reasonOf(error: unknown): string {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  if (typeof cause?.code === 'string') return cause.code;
  return error instanceof Error ? error.message : String(error);
}

/**
 * The service's HTTP routes, from a tsoa `routes.ts` or an OpenAPI document. A source that is absent, or that gives
 * no route, gives no inventory: a coverage of 0 routes would measure wrong where it should say it does not know.
 */
export function httpRoutesFrom(source: string, exclude = '', domainTags: Readonly<Record<string, readonly string[]>> = {}): HttpRoutesInput | undefined {
  const reading = readingOf(source);
  if (reading === undefined || reading.routes.length === 0) return undefined;
  const routes = reading.format === 'tsoa' ? withOpenApiTags(reading.routes, openApiRoutesNextTo(source)) : reading.routes;
  const patterns = exclude
    .split(',')
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.length > 0);

  return { routes, exclude: patterns, domainTags };
}

/** A router carries no tag: they come from an OpenAPI document of the same project, when it keeps one. */
function openApiRoutesNextTo(routerSource: string): HttpRoute[] {
  const project = projectRootOf(path.dirname(routerSource)) ?? path.dirname(path.dirname(routerSource));
  for (const name of USUAL_ROUTE_SOURCES) {
    const reading = readingOf(path.join(project, name));
    if (reading?.format === 'OpenAPI' && reading.routes.length > 0) return [...reading.routes];
  }
  return [];
}

export interface RouteCorpus {
  readonly front: boolean;
  readonly declared: boolean;
}

/**
 * A front serves no route: an inventory it does not name would be some file of its screen, a router read as a
 * service's routes, and the console would ask it for a declaration that has no object.
 */
export function routesAreLookedFor(corpus: RouteCorpus): boolean {
  return !corpus.front || corpus.declared;
}

/** What the console says of the inventory, whichever it is: a coverage that vanishes without a word reads as complete. */
export function routeSourceNotice(source: string, shown: string, translate: Translate<MessageKey>): string {
  const reading = readingOf(source);
  if (reading === undefined) return translate(isServedRoutesFile(source) ? 'run.routesNotFetched' : 'run.routesAbsent');
  const named = reading.origin ?? shown;
  if (reading.routes.length === 0) return translate('run.routesUnread', { source: named });
  return translate('run.routesRead', { count: reading.routes.length, source: named, format: reading.format });
}

interface SourceReading {
  readonly format: 'tsoa' | 'OpenAPI';
  readonly routes: ReturnType<typeof readTsoaRoutes>;
  /** The URL the routes were served at, rather than the file that keeps them. */
  readonly origin?: string;
}

function routesIn(source: string): ReturnType<typeof readTsoaRoutes> | undefined {
  return readingOf(source)?.routes;
}

function readingOf(source: string): SourceReading | undefined {
  if (!fs.existsSync(source)) return undefined;
  if (isServedRoutesFile(source)) {
    const served = parsedJson(fs.readFileSync(source, 'utf8'), source) as ServedRoutes;
    return { format: 'OpenAPI', routes: readOpenApiRoutes(openApiDocumentIn(served.document, served.url), served.documentUrl), origin: served.url };
  }
  const content = fs.readFileSync(source, 'utf8');
  const document = openApiDocumentIn(content, source);
  return document === undefined ? { format: 'tsoa', routes: readTsoaRoutes(content) } : { format: 'OpenAPI', routes: readOpenApiRoutes(document, undefined, filesReferencedFrom(source)) };
}

/** An OpenAPI document may keep its paths in files beside it, `$ref: ./paths/orders.yaml`. */
function filesReferencedFrom(source: string): ReferencedDocuments {
  // One file often holds many paths, each referred to on its own.
  const opened = new Map<string, LocatedDocument | undefined>();
  return {
    location: path.resolve(source),
    open: (reference, from) => {
      if (/^(?:[a-z][a-z\d+.-]+:)?\/\//i.test(reference)) return undefined;
      const location = path.resolve(path.dirname(from), reference);
      if (!opened.has(location)) opened.set(location, documentAt(location));
      return opened.get(location);
    },
  };
}

function documentAt(location: string): LocatedDocument | undefined {
  const text = readableText(location);
  return text === undefined ? undefined : { content: parsedYaml(text, location), location };
}

function readableText(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function isServedRoutesFile(source: string): boolean {
  return path.basename(source) === SERVED_ROUTES_FILE;
}

/** Recognised by its content: an application serves its document under any name, `api-docs` as often as `openapi.yaml`. */
function openApiDocumentIn(content: string, source: string): unknown {
  if (content.trimStart().startsWith('{')) return parsedJson(content, source);
  return /^(?:openapi|swagger)\s*:/m.test(content) ? parsedYaml(content, source) : undefined;
}

function parsedYaml(content: string, source: string): unknown {
  try {
    return parseYaml(content);
  } catch (error) {
    throw new RefusedInput(`${source} is not valid YAML. ${reasonOf(error)}`);
  }
}
