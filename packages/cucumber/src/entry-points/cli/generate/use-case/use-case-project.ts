import path from 'node:path';
import { PageRole } from '../../../../vocabulary/page-access';
import { readActions, domainOfPath, type HttpRoute } from '../../../../analysis/declarations/actions';
import { actorRegistrations } from '../../../../analysis/declarations/actor-kinds';
import { readDeclarationSites } from '../../../../analysis/declarations/declaration-sites';
import { discover } from '../../../../analysis/sources/discovery';
import { producerOfPath, readEvents, readMessageFactoryDeclarations } from '../../../../analysis/declarations/events';
import { FeatureDomains } from '../../../../analysis/sources/feature-domains';
import { diskSources } from '../../../../analysis/sources/project-sources';
import { posixPath } from '../../../../support/posix-path';
import { httpRoutesFrom, routesSourceOf } from '../../../../model/facts/project/route-inventory';
import { readSemanticsLayout } from '../../../../authoring/templates/layout';
import { readPages } from '../../../../analysis/declarations/pages';

export interface KnownUseCase {
  readonly name: string;
  readonly file: string;
  /** `POST /orders/:id`, one per route it declares. */
  readonly routes: readonly string[];
}

export interface KnownEvent {
  /** The constant that holds it: what a use case names in its `message` entry. */
  readonly name: string;
  readonly file: string;
  /** The event on the wire, `StockShortage`. */
  readonly id: string;
  readonly topic: string;
  /** The service that publishes it: its file under `semantics/messages/`. */
  readonly producer?: string;
  readonly factory?: string;
}

/** A page a use case of the screen may open first: one with a route. */
export interface KnownPage {
  readonly name: string;
  /** `/orders/:orderId`: its `:segments` become the parameters of `exec`. */
  readonly route: string;
  readonly file: string;
}

/** A message factory a channel declares: what turns a scenario's payload into the message sent. */
export interface KnownFactory {
  readonly name: string;
  readonly written: string;
  readonly code?: string;
  readonly file: string;
  readonly line: number;
}

/** What a new use case is chosen among, and what it must not repeat. */
export interface UseCaseProject {
  /** Whether `init.ts` is there: a project without one has it started. */
  readonly started: boolean;
  /** None when its features are not split into folders: its use cases are then the project's. */
  readonly domains: readonly string[];
  readonly useCases: readonly KnownUseCase[];
  /** The routes of the project's inventory; none when it keeps no inventory. */
  readonly routes?: readonly string[];
  readonly events: readonly KnownEvent[];
  /** The message formats the channels declare (`messageFactories`): an event names one when there are several. */
  readonly factories: readonly KnownFactory[];
  /** As the phrases name them: `customer`, `warehouse clerk`. */
  readonly actors: readonly string[];
  /** The content pages a use case of the screen may open first. */
  readonly pages: readonly KnownPage[];
  /** It declares a page with a route, of content or of refusal: a front, whose use cases are played on the screen. */
  readonly onScreen: boolean;
}

/** Read as `check` reads the suite at `root`; the inventory is found from `projectDirectory`, where `semantic-cucumber.json` lives. */
export function readUseCaseProject(root: string, projectDirectory = root): UseCaseProject {
  const { featureFiles, stepFiles, systemFiles } = discover(root);
  const files = [...new Set([...stepFiles, ...systemFiles])].map((file) => ({ file, source: diskSources.read(file) }));
  const routes = httpRoutesFrom(routesSourceOf(projectDirectory, root))?.routes;
  const layout = readSemanticsLayout(root);
  return {
    started: layout.initFile !== undefined,
    domains: domainsOf(featureFiles, root, layout.domains),
    useCases: files.flatMap(({ file, source }) => useCasesIn(file, source)),
    ...(routes === undefined ? {} : { routes: routes.map(writtenRoute) }),
    events: files.flatMap(({ file, source }) => eventsIn(file, source)),
    factories: files.flatMap(({ file, source }) => readMessageFactoryDeclarations(source).map((factory) => ({ ...factory, file }))),
    actors: actorsIn(files),
    pages: files.flatMap(({ file, source }) => pagesIn(file, source)),
    onScreen: files.some(({ source }) => readPages(source).some((page) => page.route !== undefined)),
  };
}

/**
 * The steps file where the phrases of a new use case's domain are already written. Out of `domains/`, every use case of
 * the project sits in one file, which says nothing of where its phrases belong: none is named.
 */
export function stepsFileOfTheDomain(
  root: string,
  semanticsDir: string,
  useCasesFile: string | undefined,
  useCases: readonly { readonly name: string; readonly file: string }[],
): string | undefined {
  if (useCasesFile === undefined || !isInsideFolder(useCasesFile, path.join(semanticsDir, 'domains'))) return undefined;
  return stepsFilePlaying(root, useCases.filter((useCase) => useCase.file === useCasesFile).map((useCase) => useCase.name));
}

function isInsideFolder(file: string, folder: string): boolean {
  const relative = path.relative(folder, file);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** The steps file that imports the most of these use cases: where the phrases of their domain are already written. */
export function stepsFilePlaying(root: string, useCases: readonly string[]): string | undefined {
  const played = discover(root).stepFiles.map((file) => ({ file, count: importedNames(diskSources.read(file)).filter((name) => useCases.includes(name)).length }));
  const [most] = played.filter((candidate) => candidate.count > 0).sort((left, right) => right.count - left.count);
  return most?.file;
}

function importedNames(source: string): string[] {
  return [...source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from/g)].flatMap((match) =>
    (match[1] ?? '').split(',').map((name) => name.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0] ?? ''),
  );
}

/**
 * The routes of the inventory closest to a route outside it, of its method, the most path segments in common first:
 * undefined when the inventory has the route, or the project has no inventory.
 */
export function outsideTheInventory(route: string, routes: readonly string[] | undefined): string[] | undefined {
  if (routes === undefined || routes.some((known) => routeShape(known) === routeShape(route))) return undefined;
  const [method] = route.split(' ');
  return routes
    .filter((known) => known.split(' ')[0] === method)
    .map((known) => ({ known, shared: sharedSegments(route, known) }))
    .sort((first, second) => second.shared - first.shared)
    .slice(0, CLOSEST_ROUTES)
    .map(({ known }) => known);
}

const CLOSEST_ROUTES = 3;

function sharedSegments(route: string, other: string): number {
  const others = segmentsOf(other);
  return segmentsOf(route).filter((segment, index) => segment === others[index]).length;
}

function segmentsOf(route: string): string[] {
  return (routeShape(route).split(' ')[1] ?? '').split('/').filter((segment) => segment !== '');
}

/** A route as its method and the shape of its path: `/orders/:id` and `/orders/:orderId` are the same route. */
export function routeShape(route: string): string {
  return route.replace(/:[^/\s]+/g, ':');
}

function domainsOf(featureFiles: readonly string[], root: string, declared: readonly string[]): string[] {
  const features = new FeatureDomains(featureFiles.map((file) => posixPath(path.relative(root, file))), '');
  return [...new Set([...features.folders(), ...declared])].sort();
}

function useCasesIn(file: string, source: string): KnownUseCase[] {
  const declared = readActions(source, domainOfPath(file), file);
  return readDeclarationSites(file, source).useCases.map(({ name }) => {
    const action = declared.find((candidate) => candidate.name === name);
    const routes = [...(action?.routes ?? []), ...(action?.triggers ?? []).flatMap((trigger) => trigger.routes)];
    return { name, file, routes: routes.map(writtenRoute) };
  });
}

function eventsIn(file: string, source: string): KnownEvent[] {
  return readEvents(source, { producer: producerOfPath(file) })
    .filter((event) => new RegExp(String.raw`\bconst\s+${event.name}\s*=\s*Messages\.create\b`).test(source))
    .map((event) => ({
      name: event.name,
      file,
      id: event.id,
      topic: event.topic,
      ...(event.producer === undefined ? {} : { producer: event.producer }),
      ...(event.factory === undefined ? {} : { factory: event.factory }),
    }));
}

/** The types of actor the project lists, as the phrases name them: an anonymous one has no class, and counts all the same. */
function actorsIn(files: readonly { readonly source: string }[]): string[] {
  return [...new Set(files.flatMap(({ source }) => actorRegistrations(source).map(([type]) => type)))];
}

// A page a refusal lands on is where a use case ends, never the page it opens.
function pagesIn(file: string, source: string): KnownPage[] {
  return readPages(source).flatMap((page) => (page.route === undefined || page.role !== PageRole.CONTENT ? [] : [{ name: page.variable, route: page.route, file }]));
}

function writtenRoute(route: HttpRoute): string {
  return colonParams(`${route.method.toUpperCase()} ${route.path}`);
}

/** A route as the library declares it: tsoa and OpenAPI write `{orderId}`, which a call would send as a literal path. */
export function colonParams(route: string): string {
  return route.replace(/\{([^}]+)\}/g, ':$1');
}
