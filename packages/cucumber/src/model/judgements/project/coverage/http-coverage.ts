import { referencedContent, type LocatedDocument, type ReferencedDocuments } from '../../../facts/project/openapi-references';
import type { HttpRoute } from '../../../../analysis/declarations/actions';
import { percentOf } from './percent';
import { unknownDomainTagKeys, type UnknownDomainTagKey } from './domain-tag-keys';
import { tagsOfDomains } from '../../../facts/project/domain-tags';
import type { DomainRoutesTaggedElsewhere } from './routes-tagged-elsewhere';
import { strongestProof, type CaseProof } from '../cases/case-proof';

/**
 * Always labelled "HTTP routes", never "use cases": an app may also react to events, which this view says nothing of.
 * The action-to-route bridge is the action's declared `route:`, independent of how its `exec` is written.
 */
export interface HttpCoverage {
  /** After exclusion. */
  readonly total: number;
  /** Proven by the run when there is one, written otherwise, as the cases are. */
  readonly covered: number;
  readonly attached?: number;
  /** The routes of the inventory an action used by a scenario declares, played or not. */
  readonly written?: number;
  readonly withoutScenario?: number;
  /** With a run, the written routes no scenario declaring them played; absent from a model frozen before it. */
  readonly notPlayed?: number;
  /** With a run, the written routes a scenario declaring them failed on; absent from a model frozen before it. */
  readonly failed?: number;
  readonly uncalled?: number;
  readonly percent: number;
  readonly excluded: number;
  /** In a model frozen before `attached`, no use case a scenario plays declared them: the rule was not the same. */
  readonly untested: readonly HttpRoute[];
  readonly coveredRoutes?: readonly HttpRoute[];
  readonly attachedRoutes?: readonly HttpRoute[];
  /** Every route the app serves, exclusions included: what another service's calls are joined to on the application's map. */
  readonly routes: readonly HttpRoute[];
  /** Actions whose route matches no route of the app: likely drift. */
  readonly orphans: readonly HttpRoute[];
  /** Tested actions without a declared `route`: told, so the percentage does not pass for the truth while ignoring them. */
  readonly actionsWithoutRoute: number;
  /**
   * What the run says of the routes no action attaches: those a `When` called — tested by a scenario
   * not migrated yet — and those nothing called. Absent without a run that saw calls: then nothing is measured.
   */
  readonly calls?: {
    readonly called: readonly HttpRoute[];
    readonly neverCalled: readonly HttpRoute[];
  };
}

/**
 * What the suite plays of the routes: those declared by an action that a scenario performs, and, with a
 * run, the requests of the scenarios that passed. A route only declared by an action nobody performs is not covered.
 */
export interface PlayedRoutes {
  readonly written: readonly HttpRoute[];
  /** Absent without a run: the written routes then count. */
  readonly plays?: readonly ScenarioPlay[];
}

/** A scenario of the run: the routes of the use cases it plays, the requests it sent, and how it stands. */
export interface ScenarioPlay {
  readonly declared: readonly HttpRoute[];
  readonly calls: readonly CalledRoute[];
  readonly proof: CaseProof;
}

/** A request the tests sent to the application, its path concrete (`/v1/orders/o-1`). */
export interface CalledRoute {
  readonly method: string;
  readonly path: string;
}

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'] as const;

/** Generated code in a stable format: a textual parse is reliable here, where hand-written Express would not be. */
export function readTsoaRoutes(source: string): HttpRoute[] {
  const call = new RegExp(String.raw`\bapp\.(${HTTP_METHODS.join('|')})\(\s*['"]([^'"]+)['"]`, 'g');
  const routes: HttpRoute[] = [];
  let match: RegExpExecArray | null;
  while ((match = call.exec(source)) !== null) {
    if (match[1] !== undefined && match[2] !== undefined) {
      routes.push({ method: match[1].toUpperCase(), path: match[2] });
    }
  }
  return dedupe(routes);
}

/**
 * Full path = base + path; the base is the path of the first `servers[].url` in OpenAPI 3 — the operation's, else its
 * path's, else the document's —, `basePath` in Swagger 2. A relative server is relative to `documentUrl`, where the
 * document was served, else to the root. A path written as a `$ref` is read where it is, in another file when
 * `documents` can open it. Tolerates a partial document.
 */
export function readOpenApiRoutes(spec: unknown, documentUrl?: string, documents?: ReferencedDocuments): HttpRoute[] {
  if (spec === null || typeof spec !== 'object') return [];
  const doc = spec as Record<string, unknown>;
  const whole: LocatedDocument = { content: doc, location: documents?.location ?? '' };
  const paths = referencedContent(doc['paths'], whole, documents);
  if (paths === undefined) return [];

  const documentBase = serverPath(doc, documentUrl) ?? swaggerBase(doc);
  const routes: HttpRoute[] = [];
  for (const [path, written] of Object.entries(paths.content)) {
    const item = referencedContent(written, paths.document, documents)?.content;
    if (item === undefined) continue;
    const pathBase = serverPath(item, documentUrl) ?? documentBase;
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (op === undefined) continue;
      const tag = firstTag(op);
      routes.push({ method: method.toUpperCase(), path: join(serverPath(op, documentUrl) ?? pathBase, path), ...(tag === undefined ? {} : { tag }) });
    }
  }
  return dedupe(routes);
}

function firstTag(op: unknown): string | undefined {
  if (op === null || typeof op !== 'object') return undefined;
  const tags = (op as Record<string, unknown>)['tags'];
  return Array.isArray(tags) && typeof tags[0] === 'string' ? tags[0] : undefined;
}

/** The path the first server of a document, a path or an operation serves under; undefined when it names none. */
function serverPath(described: unknown, documentUrl: string | undefined): string | undefined {
  const servers = (described as { readonly servers?: unknown } | null)?.servers;
  const server = Array.isArray(servers) ? (servers[0] as { readonly url?: unknown; readonly variables?: unknown } | null | undefined) : undefined;
  if (typeof server?.url !== 'string') return undefined;
  const written = withDefaults(server.url, server.variables);
  const path = pathOfUrl(written);
  if (path === '' || path.startsWith('/')) return withoutDotSegments(path);
  const folder = documentUrl === undefined ? '/' : pathOfUrl(documentUrl).replace(/[^/]*$/, '') || '/';
  return withoutDotSegments(`${folder}${path}`);
}

// Not through `URL`, which would encode the braces of a parameter.
function pathOfUrl(url: string): string {
  return url.replace(/[?#].*$/, '').replace(/^(?:[a-z][a-z\d+.-]*:)?\/\/[^/]*/i, '');
}

/** An absolute path once its `.` and `..` are followed, without its last slash; an empty segment is one like another. */
function withoutDotSegments(path: string): string {
  const served: string[] = [];
  for (const segment of path.split('/').slice(1)) {
    if (segment === '..') served.pop();
    else if (segment !== '.') served.push(segment);
  }
  return stripTrailingSlash(served.map((segment) => `/${segment}`).join(''));
}

/** `{version}` reads the default the server declares for it; one without a default stays, as a parameter of the path. */
function withDefaults(url: string, variables: unknown): string {
  return url.replace(/\{([^{}]+)\}/g, (written, name: string) => {
    const value = (variables as Record<string, { readonly default?: unknown } | null> | null | undefined)?.[name]?.default;
    return typeof value === 'string' || typeof value === 'number' ? String(value) : written;
  });
}

function swaggerBase(doc: Record<string, unknown>): string {
  const basePath = doc['basePath'];
  return typeof basePath === 'string' ? stripTrailingSlash(basePath) : '';
}

export function buildHttpCoverage(
  routes: readonly HttpRoute[],
  actionRoutes: readonly HttpRoute[],
  exclude: readonly string[] = [],
  actionsWithoutRoute = 0,
  calledRoutes: readonly CalledRoute[] = [],
  played?: PlayedRoutes,
  isCounted: (route: HttpRoute) => boolean = () => true,
): HttpCoverage {
  const inventory = dedupe([...routes]);
  const excluded = inventory.filter((route) => isExcluded(route.path, exclude));
  const considered = countedRoutes(inventory, exclude).filter(isCounted);

  // Measured against the whole inventory, exclusions included: an action aiming at an excluded
  // route is no orphan, only out of the count.
  const attached = attachedRouteKeys(actionRoutes, played, inventory);
  const written = reachedRoutes(played?.written ?? actionRoutes, inventory);
  const reached = played === undefined ? written : provenRoutes(played, inventory);
  const isCovered = (route: HttpRoute): boolean => reached.has(routeKey(route));
  const covered = considered.filter(isCovered);
  const writtenRoutes = considered.filter((route) => written.has(routeKey(route)));
  const attachedRoutes = considered.filter((route) => attached.has(routeKey(route)));
  const untested = considered.filter((route) => !attached.has(routeKey(route)));
  const orphans = dedupe([...actionRoutes]).filter((action) => routeOfCall(action, inventory) === undefined);

  return {
    total: considered.length,
    covered: covered.length,
    ...(played === undefined ? {} : { attached: attachedRoutes.length, attachedRoutes, written: writtenRoutes.length, withoutScenario: attachedRoutes.length - writtenRoutes.length }),
    ...(played?.plays === undefined ? {} : unprovenCounts(writtenRoutes.filter((route) => !isCovered(route)), played.plays, inventory)),
    percent: considered.length === 0 ? 0 : percentOf(covered.length, considered.length),
    excluded: excluded.length,
    untested,
    coveredRoutes: covered,
    routes: inventory,
    orphans,
    actionsWithoutRoute,
    ...(calledRoutes.length === 0 ? {} : { calls: splitByCalls(untested, considered, calledRoutes) }),
  };
}

function unprovenCounts(unproven: readonly HttpRoute[], plays: readonly ScenarioPlay[], inventory: readonly HttpRoute[]): { notPlayed: number; failed: number; uncalled: number } {
  const proofs = unproven.map((route) => {
    const declaring = plays.filter((play) => reachedRoutes(play.declared, inventory).has(routeKey(route)));
    return strongestProof(declaring.map((play) => play.proof)) ?? 'notPlayed';
  });
  const counted = (kind: CaseProof): number => proofs.filter((proof) => proof === kind).length;
  return { notPlayed: counted('notPlayed'), failed: counted('failed'), uncalled: counted('proven') };
}

function attachedRouteKeys(declaredRoutes: readonly HttpRoute[], played: PlayedRoutes | undefined, inventory: readonly HttpRoute[]): Set<string> {
  return reachedRoutes([...declaredRoutes, ...(played?.written ?? [])], inventory);
}

function splitByCalls(
  untested: readonly HttpRoute[],
  inventory: readonly HttpRoute[],
  calledRoutes: readonly CalledRoute[],
): NonNullable<HttpCoverage['calls']> {
  const reached = reachedRoutes(calledRoutes, inventory);
  return {
    called: untested.filter((route) => reached.has(routeKey(route))),
    neverCalled: untested.filter((route) => !reached.has(routeKey(route))),
  };
}

/**
 * The declared route a concrete call reached: among those it fits, the one with the most literal segments —
 * `/v1/orders/count` is not `/v1/orders/:id`, and crediting both would call a route that was not.
 */
export function routeOfCall<Route extends HttpRoute>(call: CalledRoute, inventory: readonly Route[]): Route | undefined {
  const literals = (route: HttpRoute): number => segments(route.path).filter((segment) => !isParam(segment)).length;
  return inventory
    .filter((route) => fits(route, call))
    .sort((a, b) => literals(b) - literals(a))[0];
}

/**
 * The covered routes, by their keys: without a run, those a use case a scenario plays declares; with one, those a
 * scenario that passed called while playing a use case that declares them. A route a step not migrated yet calls
 * stays uncovered, even when another scenario plays its use case.
 */
function provenRoutes(played: PlayedRoutes, inventory: readonly HttpRoute[]): Set<string> {
  if (played.plays === undefined) return reachedRoutes(played.written, inventory);
  return new Set(
    played.plays
      .filter((play) => play.proof === 'proven')
      .flatMap((play) => {
        const called = reachedRoutes(play.calls, inventory);
        return [...reachedRoutes(play.declared, inventory)].filter((key) => called.has(key));
      }),
  );
}

function reachedRoutes(calls: readonly CalledRoute[], inventory: readonly HttpRoute[]): Set<string> {
  return new Set(
    calls.flatMap((call) => {
      const route = routeOfCall(call, inventory);
      return route === undefined ? [] : [routeKey(route)];
    }),
  );
}

const routeKey = (route: HttpRoute): string => `${route.method.toUpperCase()} ${route.path}`;

export interface DomainRouteCoverage {
  readonly domain: string;
  /** Absent from a model frozen before it. */
  readonly tags?: readonly string[];
  readonly covered: number;
  readonly total: number;
  readonly percent: number;
}

/** A tag no domain claims, or the routes without a tag: what is left to test there. */
export interface UntestedApiDomain {
  /** Absent for the routes without a tag, listed last. */
  readonly tag?: string;
  readonly routes: readonly HttpRoute[];
}

/** A domain without a tag, and the unclaimed tags of the routes its use cases call: what to associate it with. */
export interface DomainTagSuggestion {
  readonly domain: string;
  readonly tags: readonly string[];
}

/**
 * The route coverage of each domain of features/: the routes of the tags associated with it, by name or
 * declared, tested or not. Nothing is learned from what is covered: a test added never changes a domain's total.
 */
export interface DomainCoverage {
  readonly perDomain: readonly DomainRouteCoverage[];
  readonly untestedApi: readonly UntestedApiDomain[];
  /** The untested routes of the tags a domain claims — what `untestedApi` leaves out. */
  readonly untestedInTestedDomains: readonly HttpRoute[];
  readonly unclaimedTags: readonly string[];
  readonly suggestions: readonly DomainTagSuggestion[];
  /** The routes no domain claims, each once; absent from a model frozen before it. */
  readonly routesOutsideDomains?: number;
  /** The keys of domainTags that name no domain; absent from a model frozen before it. */
  readonly unknownTagKeys?: readonly UnknownDomainTagKey[];
  /** The routes the use cases of a domain call under the tag of another, which counts them; absent from a model frozen before it. */
  readonly taggedElsewhere?: readonly DomainRoutesTaggedElsewhere[];
}

/** The routes of each domain, by the tags it takes or declares, and the declared keys that name no domain. */
export function domainRouteCoverage(
  routes: readonly HttpRoute[],
  declared: Readonly<Record<string, readonly string[]>>,
  domains: readonly string[],
  actions: readonly { readonly domain: string; readonly routes: readonly HttpRoute[] }[],
  played: PlayedRoutes,
  exclude: readonly string[] = [],
  isCounted?: (route: HttpRoute) => boolean,
): DomainCoverage {
  const tags = [...new Set(routes.flatMap((route) => route.tag ?? []))];
  return { ...buildDomainCoverage(routes, actions, tagsOfDomains(domains, tags, declared), played, exclude, isCounted), unknownTagKeys: unknownDomainTagKeys(declared, domains) };
}

export function buildDomainCoverage(
  appRoutes: readonly HttpRoute[],
  actions: readonly { readonly domain: string; readonly routes: readonly HttpRoute[] }[],
  tagsByDomain: ReadonlyMap<string, readonly string[]>,
  played: PlayedRoutes,
  exclude: readonly string[] = [],
  isCounted: (route: HttpRoute) => boolean = () => true,
): DomainCoverage {
  const inventory = dedupe([...appRoutes]);
  const counted = countedRoutes(inventory, exclude).filter(isCounted);
  const reached = provenRoutes(played, inventory);
  const isCovered = (route: HttpRoute): boolean => reached.has(routeKey(route));
  const attached = attachedRouteKeys(actions.flatMap((action) => action.routes), played, inventory);
  const claimed = new Set([...tagsByDomain.values()].flat());

  const perDomain = [...tagsByDomain]
    .filter(([, tags]) => tags.length > 0)
    .map(([domain, tags]) => {
      const routes = counted.filter((route) => route.tag !== undefined && tags.includes(route.tag));
      const covered = routes.filter(isCovered).length;
      return { domain, tags, covered, total: routes.length, percent: routes.length === 0 ? 0 : percentOf(covered, routes.length) };
    })
    .sort((a, b) => a.percent - b.percent || b.total - a.total);

  const untested = counted.filter((route) => !attached.has(routeKey(route)));
  const unclaimedRoutes = new Map<string | undefined, HttpRoute[]>();
  for (const route of untested) {
    if (route.tag !== undefined && claimed.has(route.tag)) continue;
    unclaimedRoutes.set(route.tag, [...(unclaimedRoutes.get(route.tag) ?? []), route]);
  }
  const unclaimedTags = [...new Set(counted.flatMap((route) => (route.tag === undefined || claimed.has(route.tag) ? [] : [route.tag])))];

  return {
    perDomain,
    untestedApi: [...unclaimedRoutes]
      .map(([tag, routes]): UntestedApiDomain => (tag === undefined ? { routes } : { tag, routes }))
      .sort((a, b) => Number(a.tag === undefined) - Number(b.tag === undefined) || b.routes.length - a.routes.length),
    untestedInTestedDomains: untested.filter((route) => route.tag !== undefined && claimed.has(route.tag)),
    unclaimedTags,
    suggestions: suggestedTags(actions, inventory, tagsByDomain, new Set(unclaimedTags)),
    routesOutsideDomains: counted.filter((route) => route.tag === undefined || !claimed.has(route.tag)).length,
  };
}

function suggestedTags(
  actions: readonly { readonly domain: string; readonly routes: readonly HttpRoute[] }[],
  inventory: readonly HttpRoute[],
  tagsByDomain: ReadonlyMap<string, readonly string[]>,
  unclaimed: ReadonlySet<string>,
): DomainTagSuggestion[] {
  return [...tagsByDomain]
    .filter(([, tags]) => tags.length === 0)
    .map(([domain]) => {
      const called = reachedRoutes(actions.filter((action) => action.domain === domain).flatMap((action) => action.routes), inventory);
      const tags = inventory.flatMap((route) => (route.tag !== undefined && unclaimed.has(route.tag) && called.has(routeKey(route)) ? [route.tag] : []));
      return { domain, tags: [...new Set(tags)] };
    })
    .filter((suggestion) => suggestion.tags.length > 0);
}

/**
 * Whether a call or an action route lands on this declared route. Only the declared route's parameters
 * stand for any segment: a parameter on the calling side is a parameter, and a literal is that literal —
 * `/labels/:trackingNumber` must not land on `/:orderId/shipment`. Parameter names do not count.
 */
function fits(declared: HttpRoute, reaching: CalledRoute): boolean {
  if (declared.method.toUpperCase() !== reaching.method.toUpperCase()) return false;
  const declaredSegments = segments(declared.path);
  const reachingSegments = segments(reaching.path);
  if (declaredSegments.length !== reachingSegments.length) return false;
  return declaredSegments.every((segment, index) => isParam(segment) || segment === reachingSegments[index]);
}

const isParam = (segment: string): boolean => segment.startsWith(':') || segment.startsWith('{');

const segments = (path: string): string[] => path.split('/').filter((s) => s.length > 0);

/**
 * The routes a coverage counts: the inventory but those the project excludes. Matching a call stays against the whole
 * inventory, an action aiming at an excluded route being out of the count, not an orphan.
 */
export function countedRoutes(inventory: readonly HttpRoute[], exclude: readonly string[]): HttpRoute[] {
  return inventory.filter((route) => !isExcluded(route.path, exclude));
}

/** Anchored; `*` matches anything, slashes included. */
function isExcluded(path: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    const regex = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    return regex.test(path);
  });
}

function dedupe(routes: HttpRoute[]): HttpRoute[] {
  const seen = new Set<string>();
  return routes.filter((route) => {
    const key = `${route.method.toUpperCase()} ${route.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const stripTrailingSlash = (value: string): string => value.replace(/\/+$/, '');
const join = (base: string, path: string): string => `${base}${path.startsWith('/') ? '' : '/'}${path}`;
