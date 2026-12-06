import type { PageAccess } from '../../../vocabulary/outcome-kind';
import type { PageDeclaration, PageRegion, PageTarget } from '../../../analysis/declarations/pages';
import { sameLocator, withoutChosenRow } from './locator-identity';
import type { ActRecord } from '../run/observed-run';

/** A declared page as the report shows it: the declaration, plus the scenarios that went through it. */
export interface PageEntry {
  readonly variable: string;
  readonly kind: 'page' | 'layout';
  readonly route?: string;
  readonly description?: string;
  readonly role: string;
  /** Who may see it, as it declares it; absent on a page a refusal lands on, on the layout, and in a model older than 166. */
  readonly access?: PageAccess;
  readonly regions: readonly PageRegion[];
  readonly targets: readonly PageTarget[];
  /** The keys (`scenarioKey`) of the scenarios whose journey went through this page, in corpus order. */
  readonly scenarios: readonly string[];
  /** The replay frame that shows the page as it was captured during the run — absent without a run. */
  readonly capture?: PageCapture;
  /** What the run shows of each region and target: who reached it, and a frame where it is on screen. */
  readonly elements?: readonly ElementEvidence[];
}

/** A region or target as the run met it. */
export interface ElementEvidence {
  readonly key: string;
  /** The scenarios whose run read the region or acted on the target. */
  readonly scenarios: readonly string[];
  /** The scenarios that waited for it without acting on it (`actor.waitFor`): it was their landmark. */
  readonly landmarkFor?: readonly string[];
  /** A frame where the element is on screen, and its box there — absent when no run met it. */
  readonly shot?: ElementShot;
}

export interface ElementShot extends PageCapture {
  /** The element's box in the viewport — a fallback when its nodes cannot be found back. */
  readonly box: Box;
  /**
   * The element's nodes in the frame's snapshot: found back in the rebuilt page, they give its real
   * place even inside a container scrolled on its own, which a viewport box does not survive.
   */
  readonly nodeIds?: readonly number[];
  /**
   * The element was touched through one of its own parts (a dialog through its confirm button): the
   * frame shows that part, and the element is its nearest ancestor of this role.
   */
  readonly enclosingRole?: string;
}

interface Located {
  readonly box?: Box;
  readonly nodeId?: number;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A replay frame, by scenario key and frame index in that scenario's replay. */
export interface PageCapture {
  readonly scenario: string;
  readonly frame: number;
}

/** The replay frames of a scenario, keyed like the execution overlay, with the systems each step reads. */
export interface ScenarioFrames {
  readonly key: string;
  readonly frames: readonly ReplayFrame[];
  /** Whether the scenario passed: a failed one may show the page broken. */
  readonly passed?: boolean;
  readonly gherkin?: readonly { readonly systems?: readonly { readonly key: string }[] }[];
  /** The targets the scenario waited for without acting on them. */
  readonly landmarks?: readonly { readonly locator: GestureLocator; readonly url: string }[];
}

type ReplayFrameUrl = { readonly url: string; readonly gesture?: { readonly verb: string }; readonly act?: ActRecord; readonly useCase?: string; readonly signingIn?: string };

type GestureLocator = { readonly kind: string; readonly within?: object };

interface TouchedElement {
  readonly locator: GestureLocator;
  readonly located: Located;
}

type ReplayFrame = ReplayFrameUrl & {
  readonly moment?: string;
  readonly step?: number;
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly gesture?: {
    readonly verb: string;
    readonly value?: string;
    readonly target?: Located;
    readonly targetLocator?: GestureLocator;
    readonly destination?: Located;
    readonly destinationLocator?: GestureLocator;
  };
  readonly highlights?: readonly (Located & { readonly matched?: boolean })[];
};

/** What became of a navigation: the page reached, an access outcome page (401/403/404), or elsewhere. */
export type AccessOutcome = 'reached' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'redirected';

/** A page the scenario asked for by its address, and where the app actually took it. */
export interface AccessAttempt {
  readonly target: string;
  readonly landed: string;
  readonly outcome: AccessOutcome;
  /** Who asked for the page, and as what; none on a run older than the measure. */
  readonly act?: ActRecord;
}

const ACCESS_ROLES: readonly string[] = ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND'];

/**
 * The scenario's attempts to open a page by its address. A refusal leaves no trace in the journey —
 * the guard redirects before the page shows — but the navigation names the page asked for, and the
 * next frame shows where the app landed: on that page, on a page whose role is an access outcome,
 * or somewhere else.
 */
export function accessAttemptsOf(
  frames: readonly ReplayFrame[],
  pages: readonly { readonly route?: string; readonly role: string }[],
  routes: readonly string[],
  refusal?: ConfirmedRefusal,
): AccessAttempt[] {
  const attempts: AccessAttempt[] = [];
  frames.forEach((frame, index) => {
    // The sign-in prepares its actor: what it navigates to is no page asked for, refused or reached.
    const asked = showsThePageBeingLeft(frame) && frame.signingIn === undefined ? frame.gesture?.value : undefined;
    if (asked === undefined) return;
    const arrival = frames.slice(index + 1).find((next) => !showsThePageBeingLeft(next));
    if (arrival === undefined) return;
    const target = routeOfUrl(asked, routes);
    const landed = routeOfUrl(arrival.url, routes);
    const role = pages.find((page) => page.route === landed)?.role;
    const outcome: AccessOutcome =
      landed === target ? 'reached' : role !== undefined && ACCESS_ROLES.includes(role) ? (role as AccessOutcome) : 'redirected';
    attempts.push({ target, landed, outcome, ...(frame.act === undefined ? {} : { act: frame.act }) });
  });
  return refusal === undefined || attempts.length === 0 ? attempts : withConfirmedRefusal(attempts, refusal);
}

/** The refusal a `Then.UI.AccessDenied` confirmed, as the run keeps it. */
export interface ConfirmedRefusal {
  readonly kind: 'unauthenticated' | 'forbidden';
  readonly atOpening?: true;
}

/**
 * A guard that refuses without a page of its own leaves an arrival elsewhere, or the same address with nothing on it:
 * the `Then.UI.AccessDenied` that passed is the proof, and it concerns the last page asked for. Only when that opening
 * was the last gesture tried: a refusal met by a gesture on the page opened (a hidden button, a wrong password) is
 * the gesture's, not the page's.
 */
function withConfirmedRefusal(attempts: AccessAttempt[], refusal: ConfirmedRefusal): AccessAttempt[] {
  const last = attempts[attempts.length - 1]!;
  const pageRefused = refusal.atOpening === true && (last.outcome === 'redirected' || last.outcome === 'reached');
  if (!pageRefused) return attempts;
  return [...attempts.slice(0, -1), { ...last, outcome: refusal.kind === 'forbidden' ? 'FORBIDDEN' : 'UNAUTHENTICATED' }];
}

/** A scenario's journey, keyed like the execution overlay. */
export interface ScenarioJourney {
  readonly key: string;
  readonly journey: readonly string[];
}

/** Whether a URL path is the one a route pattern (`/tasks/:id`) names. */
export function routeMatches(route: string, path: string): boolean {
  const routeSegments = segmentsOf(route);
  const pathSegments = segmentsOf(path);
  return (
    routeSegments.length === pathSegments.length &&
    routeSegments.every((segment, i) => segment.startsWith(':') || segment === pathSegments[i])
  );
}

/**
 * The page route a URL lands on. An exact match first, a literal route winning over a
 * parameterised one (`/tasks/new` before `/tasks/:id`). Failing that, the longest declared route
 * the path starts with: a child route renders inside its parent page (a product drawer inside the
 * warehouse detail), so the parent is what is on screen. An undeclared path is kept as it is, so
 * that the journey never hides a page the corpus forgot to declare.
 */
export function routeOfUrl(url: string, routes: readonly string[]): string {
  const path = pathnameOf(url);
  const parameters = (route: string): number => segmentsOf(route).filter((s) => s.startsWith(':')).length;
  const exact = routes.filter((route) => routeMatches(route, path)).sort((a, b) => parameters(a) - parameters(b));
  if (exact[0] !== undefined) return exact[0];
  const pathSegments = segmentsOf(path);
  const parents = routes
    .filter((route) => segmentsOf(route).length > 0 && routeMatches(route, `/${pathSegments.slice(0, segmentsOf(route).length).join('/')}`))
    .sort((a, b) => segmentsOf(b).length - segmentsOf(a).length || parameters(a) - parameters(b));
  return parents[0] ?? path;
}

/**
 * The URLs of the pages a scenario was on. A `navigate` frame shows the page being left while the
 * address is typed — the scenario's starting home page, most of the time — not a page it visited:
 * the frame after it shows where the navigation landed, redirects included.
 */
export function visitedUrls(frames: readonly ReplayFrameUrl[]): string[] {
  return frames.filter((frame) => !showsThePageBeingLeft(frame)).map((frame) => frame.url);
}

export function showsThePageBeingLeft(frame: { readonly gesture?: { readonly verb?: string } }): boolean {
  return frame.gesture?.verb === 'navigate';
}

/** A page a scenario reached, and the state its actor was in on arrival. */
export interface PageVisit {
  readonly route: string;
  readonly act: ActRecord;
}

/** The pages a scenario reached in each state its actors were in, once each. */
export function visitsOf(frames: readonly ReplayFrameUrl[], routes: readonly string[]): PageVisit[] {
  const visits = new Map<string, PageVisit>();
  for (const frame of frames) {
    if (showsThePageBeingLeft(frame) || frame.act === undefined || frame.act.throughSignIn === true) continue;
    const visit = { route: routeOfUrl(frame.url, routes), act: frame.act };
    visits.set(JSON.stringify([visit.route, visit.act.actor, visit.act.authenticated, visit.act.invalid]), visit);
  }
  return [...visits.values()];
}

/** The pages a scenario went through, in order, a page listed again only after leaving it. */
export function journeyOf(urls: readonly string[], routes: readonly string[]): string[] {
  const journey: string[] = [];
  for (const url of urls) {
    const route = routeOfUrl(url, routes);
    if (journey[journey.length - 1] !== route) journey.push(route);
  }
  return journey;
}

/**
 * The frame that shows the page as it is meant to be: one a Then checked, in a scenario that passed; then
 * one taken before a gesture, past the arrival, when the data may not be loaded yet; a failed scenario last. Corpus
 * order between equals. A `navigate` frame never counts: it shows the page being left.
 */
export function captureOf(route: string, runs: readonly ScenarioFrames[], routes: readonly string[]): PageCapture | undefined {
  let best: { capture: PageCapture; rank: number } | undefined;
  for (const run of runs) {
    let arrived = false;
    run.frames.forEach((frame, index) => {
      if (showsThePageBeingLeft(frame) || routeOfUrl(frame.url, routes) !== route) {
        arrived = false;
        return;
      }
      const rank = captureRank(run, frame, !arrived);
      arrived = true;
      if (best === undefined || rank < best.rank) best = { capture: { scenario: run.key, frame: index }, rank };
    });
  }
  return best?.capture;
}

function captureRank(run: ScenarioFrames, frame: ReplayFrame, arrival: boolean): number {
  const moment = frame.moment === 'outcome' ? 0 : arrival ? 2 : 1;
  return (run.passed === false ? 3 : 0) + moment;
}

function isOnScreen(box: Box, viewport: { readonly width: number; readonly height: number }): boolean {
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height;
}

/** Where located elements stand: their enclosing box, and their nodes when the capture knows them. */
function placeOf(located: readonly Located[]): { box: Box; nodeIds?: number[] } | undefined {
  // An element hidden on the frame drew an empty box at the origin: enclosed, it would stretch the shot to the corner.
  const shown = located.filter((l) => l.box !== undefined && l.box.width * l.box.height > 0);
  const box = enclosing(shown.map((l) => l.box!));
  if (box === undefined) return undefined;
  const nodeIds = shown.flatMap((l) => (l.nodeId === undefined ? [] : [l.nodeId]));
  return nodeIds.length === 0 ? { box } : { box, nodeIds };
}

function enclosing(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

// A Then that read the region from the frame it left, though the screen showed none of it: an absence checked, or a
// read nothing could highlight. The scenario read it; there is no image of it.
const MET_UNSEEN = Symbol('met but not seen');

/**
 * What the run shows of a page's elements. A target is met where a gesture used its very locator, as
 * the element it acted on or the place a drag dropped on —
 * the box Playwright acted on, so a role or label locator is shown without being guessed. A region
 * is met where a step reading it left an outcome frame: the elements that step read, enclosed.
 */
export function elementsOf(page: PageDeclaration, runs: readonly ScenarioFrames[], routes: readonly string[]): ElementEvidence[] {
  // The layout is on every page: any frame shows it.
  const onPage = (frame: Pick<ReplayFrame, 'url'>): boolean =>
    page.kind === 'layout' || (page.route !== undefined && routeOfUrl(frame.url, routes) === page.route);
  const collect = (
    key: string,
    locator: object | undefined,
    meet: (run: ScenarioFrames, frame: ReplayFrame) => Omit<ElementShot, 'scenario' | 'frame'> | typeof MET_UNSEEN | undefined,
  ): ElementEvidence => {
    const scenarios: string[] = [];
    let shot: ElementShot | undefined;
    let shotRank = Number.POSITIVE_INFINITY;
    for (const run of runs) {
      run.frames.forEach((frame, index) => {
        if (!onPage(frame)) return;
        const place = meet(run, frame);
        if (place !== undefined && !scenarios.includes(run.key)) scenarios.push(run.key);
        if (place === undefined || place === MET_UNSEEN) return;
        // A frame taken before a gesture, or an assertion reading below the fold, may hold the element
        // off screen: a frame showing it is preferred, the first one kept only when none does.
        // A failed scenario may show the page broken: a passed one is preferred, then on screen.
        const onScreen = frame.viewport === undefined || isOnScreen(place.box, frame.viewport);
        const rank = (run.passed === false ? 2 : 0) + (onScreen ? 0 : 1);
        if (shot === undefined || rank < shotRank) {
          shot = { scenario: run.key, frame: index, ...place };
          shotRank = rank;
        }
      });
    }
    const waitedFor = (run: ScenarioFrames): boolean =>
      locator !== undefined && (run.landmarks ?? []).some((landmark) => onPage(landmark) && sameLocator(withoutChosenRow(landmark.locator), locator));
    const landmarkFor = runs.filter(waitedFor).map((run) => run.key);
    return { key, scenarios, ...(landmarkFor.length > 0 ? { landmarkFor } : {}), ...(shot === undefined ? {} : { shot }) };
  };

  const targets = page.targets.map((target) =>
    collect(target.key, target.serialized, (_run, frame) => {
      if (target.serialized === undefined) return undefined;
      const touched = touchedBy(frame.gesture).find((element) => sameLocator(withoutChosenRow(element.locator), target.serialized!));
      return touched === undefined ? undefined : (placeOf([touched.located]) ?? MET_UNSEEN);
    }),
  );
  const regions = page.regions.map((region) => {
    const systemKey = `dom:${page.kind === 'layout' ? 'layout' : page.route}::${region.key}`;
    return collect(region.key, region.serialized, (run, frame) => {
      // A dropdown, a tab bar or a menu is also acted on: a gesture on it counts as its use.
      const used = region.serialized === undefined ? undefined : regionUseOf(region.serialized, frame.gesture);
      if (used !== undefined) return used;
      if (frame.moment !== 'outcome' || frame.step === undefined) return undefined;
      const reads = (run.gherkin?.[frame.step]?.systems ?? []).some((system) => system.key === systemKey);
      if (!reads) return undefined;
      const highlights = frame.highlights ?? [];
      const matched = highlights.filter((h) => h.matched);
      return placeOf(matched.length > 0 ? matched : highlights) ?? MET_UNSEEN;
    });
  });
  return [...regions, ...targets];
}

function regionUseOf(region: NonNullable<PageRegion['serialized']>, gesture: ReplayFrame['gesture']): Omit<ElementShot, 'scenario' | 'frame'> | typeof MET_UNSEEN | undefined {
  for (const touched of touchedBy(gesture)) {
    if (sameLocator(touched.locator, region)) return placeOf([touched.located]) ?? MET_UNSEEN;
    // An action looked up inside the element (a dialog's confirm) is a use of the element too.
    const within = touched.locator.within;
    if (within !== undefined && sameLocator(within, region)) {
      const place = placeOf([touched.located]);
      const role = region.kind === 'role' ? region.role : undefined;
      return place === undefined || role === undefined ? (place ?? MET_UNSEEN) : { ...place, enclosingRole: role };
    }
  }
  return undefined;
}

// A drag touches two elements: what it moved and where it dropped. Both are used, and only a drag has a second one.
function touchedBy(gesture: ReplayFrame['gesture']): TouchedElement[] {
  if (gesture === undefined) return [];
  return [
    ...(gesture.targetLocator !== undefined && gesture.target !== undefined ? [{ locator: gesture.targetLocator, located: gesture.target }] : []),
    ...(gesture.destinationLocator !== undefined && gesture.destination !== undefined ? [{ locator: gesture.destinationLocator, located: gesture.destination }] : []),
  ];
}

/** The declared pages, each with the scenarios whose journey went through it and a capture of it. */
export function buildPages(
  declarations: readonly PageDeclaration[],
  journeys: readonly ScenarioJourney[],
  runs: readonly ScenarioFrames[] = [],
): PageEntry[] {
  const routes = declarations.flatMap((declaration) => (declaration.route === undefined ? [] : [declaration.route]));
  return declarations.map((declaration) => {
    const route = declaration.route;
    // The layout has no route of its own, but its elements are on every page: they are measured too.
    if (route === undefined) {
      return { ...declaration, scenarios: [], ...(runs.length === 0 ? {} : { elements: elementsOf(declaration, runs, routes) }) };
    }
    const capture = captureOf(route, runs, routes);
    return {
      ...declaration,
      scenarios: journeys.filter((j) => j.journey.includes(route)).map((j) => j.key),
      ...(capture === undefined ? {} : { capture }),
      ...(runs.length === 0 ? {} : { elements: elementsOf(declaration, runs, routes) }),
    };
  });
}

function pathnameOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split(/[?#]/u)[0] ?? url;
  }
}

function segmentsOf(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}
