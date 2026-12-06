import type { ElkExtendedEdge, ElkLabel, ElkNode, ElkPoint } from 'elkjs/lib/elk-api';
import type { HttpRoute } from '../../../../../analysis/declarations/actions';
import type { ApplicationExchanges, PartialRun, Partnership } from '../../../../../model/judgements/application/application-exchanges';
import type { CrossServiceEdge } from '../../../../../model/facts/project/cross-service';
import { layeredLayout } from './graph-layout';
import { calledRoutesFirst } from '../../../../../model/judgements/application/map-judgements';
import { ambiguousCallsOf, NO_HTTP, type ExpectedRoute, type RouteServedToServices, type UnmeasuredRoutes } from '../../../../../model/judgements/application/http-links';

const BOX_WIDTH = 190;
const BOX_HEIGHT = 54;
const MARGIN = 24;
export const LABEL_HEIGHT = 11;
const LABEL_CHAR_WIDTH = 6.4;
export const LINE_HEIGHT = 13;
const ROUTE_LABEL_LENGTH = 28;
/** The routes an arrow names beside it; the others behind one more line, which opens the arrow. */
export const ROUTES_SHOWN = 6;
/** Room for the line that says how many routes are not shown: « +12 autres ». */
const MORE_LINE_LENGTH = 12;
const API_HEIGHT = 22;
// Wide enough for the longest wording the catalogues give it (the French one): the layout knows no language.
const NOWHERE_WIDTH = 152;
export const PUSH_MARK = '🔌 ';
const AT_SOURCE = { 'elk.edgeLabels.placement': 'TAIL' };
/** What comes from outside the application stands above its services, what goes out below them. */
const FROM_OUTSIDE = { 'elk.layered.layering.layerConstraint': 'FIRST' };
const TO_OUTSIDE = { 'elk.layered.layering.layerConstraint': 'LAST' };

/**
 * ELK's layered placement: the flow top to bottom, as the page scrolls, so a long chain grows the map's
 * height and never its width; arrows at right angles, every label given room of its own.
 */
const LAYOUT_OPTIONS: Readonly<Record<string, string>> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.edgeLabels.placement': 'CENTER',
  'elk.spacing.nodeNode': '28',
  'elk.spacing.edgeEdge': '10',
  'elk.spacing.edgeNode': '14',
  'elk.spacing.edgeLabel': '3',
  'elk.layered.spacing.nodeNodeBetweenLayers': '48',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
  'elk.layered.spacing.edgeNodeBetweenLayers': '14',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  // A service nothing feeds stands at the top: a chain starts there, and the Box view draws who starts it above it.
  'elk.layered.layering.strategy': 'LONGEST_PATH_SOURCE',
  // Shorter arrows than the default placement's: on a map where every service talks to one, a third narrower.
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.padding': '[top=18,left=0,bottom=12,right=24]',
};

/** A service's place in the flow: after the longest chain of events and calls that leads to it. */
export interface RankedService {
  readonly name: string;
  readonly rank: number;
}

export function mapColumnsOf(exchanges: ApplicationExchanges): ReadonlyMap<string, number> {
  return new Map(exchangeLayout(exchanges).map((service) => [service.name, service.rank]));
}

/**
 * The services in the order of the flow: an emitter before what it feeds, a caller before what it calls;
 * the services that exchange nothing — a service without a run among them — last. A cycle is cut where it closes.
 */
export function exchangeLayout(exchanges: ApplicationExchanges): RankedService[] {
  const http = exchanges.http ?? NO_HTTP;
  const feeds = [...exchanges.edges, ...http.links];
  const linked = new Set([
    ...feeds.flatMap((edge) => [edge.fromService, edge.toService]),
    ...exchanges.loose.map((event) => event.fromService),
    ...http.outside.map((api) => api.fromService),
  ]);
  const rank = new Map([...linked].map((name) => [name, 0]));
  for (let pass = 0; pass < linked.size; pass += 1) {
    for (const edge of feeds) rank.set(edge.toService, Math.max(rank.get(edge.toService) ?? 0, Math.min((rank.get(edge.fromService) ?? 0) + 1, linked.size - 1)));
  }
  const rest = Math.max(-1, ...rank.values()) + 1;
  return exchanges.services.map((service) => ({ name: service.name, rank: rank.get(service.name) ?? rest }));
}

/** A service's box, where the map draws it. */
export interface PlacedBox {
  readonly name: string;
  readonly measured: boolean;
  readonly sub: { readonly emits: number; readonly receives: number };
  readonly partial?: PartialRun;
  readonly unrecordedCalls?: true;
  /** Where the application's users come in. */
  readonly front?: true;
  /** A project outside the application that exchanges with it, drawn in the band of what comes in or goes out. */
  readonly partner?: Partnership;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** An arrow of the map; its label only on the first arrow of an event out of its emitter. */
export interface DrawnArrow {
  readonly eventId: string;
  readonly fromService: string;
  /** None for an event no service of the application is tested receiving. */
  readonly toService?: string;
  readonly loose: boolean;
  readonly route: string;
  readonly label?: Area;
  /** Where an event nobody receives ends: the box its emitter's events of that kind share. */
  readonly nowhere?: Area;
}

/**
 * An event that leaves its emitter for several receivers: one arrow out of it, named once, before it parts into a
 * branch per receiver — each branch keeps its own proof.
 */
export interface DrawnTrunk {
  readonly fromService: string;
  readonly eventId: string;
  readonly receivers: readonly string[];
  readonly route: string;
  readonly label?: Area & { readonly text: string };
}

/** Events a service receives from outside the application, from the emitter it declares or from an unknown one. */
export interface DrawnIncoming {
  readonly toService: string;
  readonly producer?: string;
  readonly eventIds: readonly string[];
  /** Its receiver is a front: it arrives by push, never from a bus. */
  readonly push: boolean;
  readonly route: string;
  readonly label: Area & { readonly text: string };
  /** The box of its emitter, shared by every arrow of a same declared emitter. */
  readonly source: Area;
  /** The emitter it declares is a service of the application, that no test of it shows emitting them: drawn from its box. */
  readonly fromService: boolean;
}

/** Routes a service plays for a service actor that no service of the application calls: from an unknown caller. */
export interface DrawnUncalled {
  readonly toService: string;
  readonly routes: readonly RouteServedToServices[];
  readonly route: string;
  readonly label: Area & { readonly text: string };
  readonly source: Area;
}

/** An HTTP arrow of the map: to the service that serves its routes, or out of the services to an external API. */
export interface DrawnCall {
  readonly fromService: string;
  /** None for an external API: no service of the application serves its routes. */
  readonly toService?: string;
  readonly system?: string;
  /** For an external API: false while a service of the application does not publish its routes. */
  readonly sure?: boolean;
  readonly kind: 'link' | 'suspect' | 'outside' | 'ambiguous';
  /** For an ambiguous call: the services that serve its routes, one of which it reaches, the map cannot tell which. */
  readonly candidates?: readonly string[];
  readonly routes: readonly ExpectedRoute[];
  /** Its routes the called service's own tests never play; absent when its run does not tell. */
  readonly unplayed?: readonly ExpectedRoute[];
  /** Its routes the called service's last run cannot tell played or not. */
  readonly unmeasured?: UnmeasuredRoutes;
  readonly route: string;
  /** Where its routes are named, one under the other: the text is that of its first. */
  readonly label: Area & { readonly text: string };
  /** The box an external API is drawn in, outside the services. */
  readonly api?: Area;
}

interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ExchangeGeometry {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly PlacedBox[];
  readonly arrows: readonly DrawnArrow[];
  readonly calls: readonly DrawnCall[];
  readonly incoming: readonly DrawnIncoming[];
  readonly uncalled: readonly DrawnUncalled[];
  readonly trunks: readonly DrawnTrunk[];
}

/**
 * Where the map draws everything, placed by ELK: a box per service, a small one per external API, a mark per
 * event no service receives; an arrow per event received, per service called, per external API, each labelled — an
 * event once, on its first arrow out of its emitter.
 */
export function exchangeGeometry(exchanges: ApplicationExchanges, topMargin = 0): ExchangeGeometry {
  const http = exchanges.http ?? NO_HTTP;
  const labelled = new Set<string>();
  const firstOut = (service: string, eventId: string): boolean => {
    const key = `${service}\u0000${eventId}`;
    if (labelled.has(key)) return false;
    labelled.add(key);
    return true;
  };
  const labelOf = (text: string) => [{ text, width: text.length * LABEL_CHAR_WIDTH, height: LABEL_HEIGHT }];
  const serviceId = (name: string) => `service:${name}`;
  const fronts = new Set(exchanges.services.filter((service) => service.front === true).map((service) => service.name));
  const eventText = (eventId: string, toService: string | undefined) => (toService !== undefined && fronts.has(toService) ? `${PUSH_MARK}${eventId}` : eventId);
  const incoming = exchanges.incoming ?? [];
  const services = new Set(exchanges.services.map((service) => service.name));
  const declaredInside = (group: (typeof incoming)[number]) => group.producer !== undefined && services.has(group.producer);
  const sourceId = (group: (typeof incoming)[number], index: number) =>
    group.producer === undefined ? `source:?:${index}` : declaredInside(group) ? serviceId(group.producer) : `source:${group.producer}`;

  const partners = new Set(exchanges.services.flatMap((service) => (service.partner === undefined ? [] : [service.name])));
  const fedFromOutside = (service: string) => incoming.some((group) => group.toService === service) || exchanges.edges.some((edge) => edge.toService === service && partners.has(edge.fromService));
  // A partner that only feeds the application stands above it, any other below: the bands of what comes in and goes out.
  const onlyEmits = (partner: string) => !exchanges.edges.some((edge) => edge.toService === partner) && !http.links.some((link) => link.toService === partner);

  const edges: ElkExtendedEdge[] = [];
  const extraNodes: ElkNode[] = [];
  const shared = sharedEvents(exchanges.edges);
  const portOf = (edge: { readonly fromService: string; readonly eventId: string }) => `port:${shared.findIndex((event) => event.fromService === edge.fromService && event.eventId === edge.eventId)}`;
  const isShared = (edge: { readonly fromService: string; readonly eventId: string }) => shared.some((event) => event.fromService === edge.fromService && event.eventId === edge.eventId);
  const edgeNames = exchanges.edges.map((edge) => (firstOut(edge.fromService, edge.eventId) ? eventText(edge.eventId, edge.toService) : undefined));
  const looseNames = exchanges.loose.map((event) => (firstOut(event.fromService, event.eventId) ? event.eventId : undefined));
  const stacks = new LabelStacks([
    ...exchanges.edges.flatMap((edge, index) => {
      const text = edgeNames[index];
      return text === undefined || isShared(edge) ? [] : [{ id: `event:${index}`, ends: `${edge.fromService}\u0000${edge.toService}`, text }];
    }),
    ...exchanges.loose.flatMap((event, index) => {
      const text = looseNames[index];
      return text === undefined ? [] : [{ id: `loose-event:${index}`, ends: event.fromService, text }];
    }),
  ]);
  exchanges.edges.forEach((edge, index) => {
    const name = edgeNames[index];
    // A shared event is named at its source, on the part its branches share before they part.
    const labels =
      name !== undefined && isShared(edge) ? { labels: labelOf(name).map((label) => ({ ...label, layoutOptions: { ...AT_SOURCE } })) } : stacks.elkLabels(`event:${index}`);
    edges.push({ id: `event:${index}`, sources: [isShared(edge) ? portOf(edge) : serviceId(edge.fromService)], targets: [serviceId(edge.toService)], ...labels });
  });
  incoming.forEach((group, index) => {
    const source = sourceId(group, index);
    if (!declaredInside(group) && !extraNodes.some((node) => node.id === source)) {
      extraNodes.push({ id: source, width: sourceLabel(group).length * LABEL_CHAR_WIDTH + 18, height: API_HEIGHT, layoutOptions: { ...FROM_OUTSIDE } });
    }
    edges.push({ id: `incoming:${index}`, sources: [source], targets: [serviceId(group.toService)], labels: labelOf(incomingLabel(group, fronts.has(group.toService))) });
  });
  // Not in the band of what goes out: an arrow that leads nowhere has no reason to cross the map.
  for (const emitter of new Set(exchanges.loose.map((event) => event.fromService))) {
    extraNodes.push({ id: nowhereId(emitter), width: NOWHERE_WIDTH, height: API_HEIGHT });
  }
  exchanges.loose.forEach((event, index) => {
    edges.push({ id: `loose-event:${index}`, sources: [serviceId(event.fromService)], targets: [nowhereId(event.fromService)], ...stacks.elkLabels(`loose-event:${index}`) });
  });
  http.links.forEach((link, index) => {
    edges.push({ id: `link:${index}`, sources: [serviceId(link.fromService)], targets: [serviceId(link.toService)], labels: [routeStackLabel(link.routes)] });
  });
  http.outside.forEach((api, index) => {
    extraNodes.push({ id: `api:${index}`, width: api.system.length * LABEL_CHAR_WIDTH + 18, height: API_HEIGHT, layoutOptions: { ...TO_OUTSIDE } });
    edges.push({ id: `outside:${index}`, sources: [serviceId(api.fromService)], targets: [`api:${index}`], labels: [routeStackLabel(api.routes)] });
  });
  const uncalled = http.uncalled ?? [];
  uncalled.forEach((group, index) => {
    extraNodes.push({ id: callerId(index), width: UNKNOWN_CALLER.length * LABEL_CHAR_WIDTH + 18, height: API_HEIGHT, layoutOptions: { ...FROM_OUTSIDE } });
    edges.push({ id: `uncalled:${index}`, sources: [callerId(index)], targets: [serviceId(group.toService)], labels: labelOf(routesLabel(group.routes)) });
  });
  const doubts = ambiguousCallsOf(http.ambiguous);
  doubts.forEach((doubt, index) => {
    // Its candidates are services of the application: it stays among them, never in the band of what goes out.
    extraNodes.push({ id: `doubt:${index}`, width: doubtText(doubt.servers.length).length * LABEL_CHAR_WIDTH + 18, height: API_HEIGHT });
    edges.push({ id: `doubt-call:${index}`, sources: [serviceId(doubt.fromService)], targets: [`doubt:${index}`], labels: [routeStackLabel(doubt.routes)] });
  });

  const placed = layeredLayout({
    id: 'map',
    layoutOptions: { ...LAYOUT_OPTIONS },
    children: [
      ...exchanges.services.map((service) => ({
        id: serviceId(service.name),
        width: BOX_WIDTH,
        height: BOX_HEIGHT,
        ...portsOf(service.name, shared),
        // Users come in through a front: the flow starts there, whatever events come back to it — unless one comes from
        // outside, whose emitter stands above it: two first rows linked by an arrow break the layout.
        ...(service.front === true && !fedFromOutside(service.name) ? { layoutOptions: { ...FROM_OUTSIDE } } : {}),
        ...(service.partner === undefined ? {} : { layoutOptions: { ...(onlyEmits(service.name) ? FROM_OUTSIDE : TO_OUTSIDE) } }),
      })),
      ...extraNodes,
    ],
    edges,
  });
  const nodeAt = new Map((placed.children ?? []).map((node) => [node.id, node]));
  const area = (shape: { x?: number; y?: number; width?: number; height?: number }): Area => ({ x: (shape.x ?? 0) + MARGIN, y: (shape.y ?? 0) + topMargin, width: shape.width ?? 0, height: shape.height ?? 0 });
  const edgeAt = new Map((placed.edges ?? []).map((edge) => [edge.id, edge as ElkExtendedEdge]));
  const pointsOf = (id: string): ElkPoint[] =>
    (edgeAt.get(id)?.sections ?? []).flatMap((section) => [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((point) => ({ x: point.x + MARGIN, y: point.y + topMargin })));
  const routeOf = (id: string): string => pathThrough(pointsOf(id));
  const labelAt = (id: string): Area | undefined => {
    const label = edgeAt.get(id)?.labels?.[0];
    return label === undefined ? undefined : area(label);
  };

  const nodes: PlacedBox[] = exchanges.services.map((service) => ({
    name: service.name,
    measured: service.measured,
    sub: { emits: service.emits, receives: service.receives },
    ...(service.partial !== undefined ? { partial: service.partial } : {}),
    ...(service.unrecordedCalls === true ? { unrecordedCalls: true as const } : {}),
    ...(service.front === true ? { front: true as const } : {}),
    ...(service.partner === undefined ? {} : { partner: service.partner }),
    ...area(nodeAt.get(serviceId(service.name))!),
  }));
  const arrows: DrawnArrow[] = [
    ...exchanges.edges.map((edge, index): DrawnArrow => {
      const label = isShared(edge) ? undefined : stacks.lineOf(`event:${index}`, labelAt);
      return { eventId: edge.eventId, fromService: edge.fromService, toService: edge.toService, loose: false, route: routeOf(`event:${index}`), ...(label === undefined ? {} : { label }) };
    }),
    ...exchanges.loose.map((event, index): DrawnArrow => {
      const label = stacks.lineOf(`loose-event:${index}`, labelAt);
      return { eventId: event.eventId, fromService: event.fromService, loose: true, route: routeOf(`loose-event:${index}`), nowhere: area(nodeAt.get(nowhereId(event.fromService))!), ...(label === undefined ? {} : { label }) };
    }),
  ];
  const stackOf = (id: string, routes: readonly ExpectedRoute[]) => ({ routes: calledRoutesFirst(routes), label: { text: routeName(calledRoutesFirst(routes)[0]!), ...labelAt(id)! } });
  const calls: DrawnCall[] = [
    ...http.links.map((link, index): DrawnCall => ({
      fromService: link.fromService,
      toService: link.toService,
      kind: link.suspect ? 'suspect' : 'link',
      ...stackOf(`link:${index}`, link.routes),
      ...(link.unplayed === undefined ? {} : { unplayed: link.unplayed }),
      ...(link.unmeasured === undefined ? {} : { unmeasured: link.unmeasured }),
      route: routeOf(`link:${index}`),
    })),
    ...http.outside.map((api, index): DrawnCall => ({
      fromService: api.fromService,
      system: api.system,
      sure: api.sure,
      kind: 'outside',
      ...stackOf(`outside:${index}`, api.routes),
      route: routeOf(`outside:${index}`),
      api: area(nodeAt.get(`api:${index}`)!),
    })),
    ...doubts.map((doubt, index): DrawnCall => ({
      fromService: doubt.fromService,
      kind: 'ambiguous',
      candidates: doubt.servers,
      ...stackOf(`doubt-call:${index}`, doubt.routes),
      route: routeOf(`doubt-call:${index}`),
      api: area(nodeAt.get(`doubt:${index}`)!),
    })),
  ];
  const incomingDrawn = incoming.map((group, index): DrawnIncoming => ({
    toService: group.toService,
    ...(group.producer === undefined ? {} : { producer: group.producer }),
    eventIds: group.eventIds,
    push: fronts.has(group.toService),
    route: routeOf(`incoming:${index}`),
    label: { text: incomingLabel(group, fronts.has(group.toService)), ...labelAt(`incoming:${index}`)! },
    source: area(nodeAt.get(sourceId(group, index))!),
    fromService: declaredInside(group),
  }));
  const uncalledDrawn = uncalled.map((group, index): DrawnUncalled => ({
    toService: group.toService,
    routes: group.routes,
    route: routeOf(`uncalled:${index}`),
    label: { text: routesLabel(group.routes), ...labelAt(`uncalled:${index}`)! },
    source: area(nodeAt.get(callerId(index))!),
  }));
  const trunks = shared.map((event): DrawnTrunk => {
    const branches = exchanges.edges.flatMap((edge, index) => (edge.fromService === event.fromService && edge.eventId === event.eventId ? [index] : []));
    const named = branches.map((index) => labelAt(`event:${index}`)).find((label) => label !== undefined);
    return {
      fromService: event.fromService,
      eventId: event.eventId,
      receivers: branches.map((index) => exchanges.edges[index]!.toService),
      route: pathThrough(trunkOf(branches.map((index) => pointsOf(`event:${index}`)))),
      ...(named === undefined ? {} : { label: { ...named, text: eventText(event.eventId, undefined) } }),
    };
  });
  return {
    width: (placed.width ?? 0) + MARGIN,
    height: (placed.height ?? 0) + topMargin,
    nodes,
    arrows,
    calls,
    incoming: incomingDrawn,
    uncalled: uncalledDrawn,
    trunks,
  };
}

interface NamedArrow {
  readonly id: string;
  /** What the arrows named in one stack share: their emitter, and their receiver if any. */
  readonly ends: string;
  readonly text: string;
}

/**
 * The names of the event arrows between the same two ends, one under the other in a single label laid out on the first:
 * side by side, each name would widen the map by its own length. Each arrow keeps its line, and a click on it.
 */
class LabelStacks {
  private readonly stackOf = new Map<string, { readonly lines: readonly NamedArrow[]; readonly at: number }>();

  constructor(named: readonly NamedArrow[]) {
    const byEnds = new Map<string, NamedArrow[]>();
    for (const arrow of named) byEnds.set(arrow.ends, [...(byEnds.get(arrow.ends) ?? []), arrow]);
    for (const lines of byEnds.values()) lines.forEach((line, at) => this.stackOf.set(line.id, { lines, at }));
  }

  /** The whole stack for the first arrow of it to lay out, nothing for the others. */
  elkLabels(id: string): Pick<ElkExtendedEdge, 'labels'> {
    const stack = this.stackOf.get(id);
    if (stack === undefined || stack.at > 0) return {};
    const widest = Math.max(...stack.lines.map((line) => line.text.length));
    return { labels: [{ text: stack.lines.map((line) => line.text).join('\n'), width: widest * LABEL_CHAR_WIDTH, height: (stack.lines.length - 1) * LINE_HEIGHT + LABEL_HEIGHT }] };
  }

  /** Where an arrow's own name is drawn, in the stack placed with the first arrow of it. */
  lineOf(id: string, placedLabelOf: (id: string) => Area | undefined): Area | undefined {
    const stack = this.stackOf.get(id);
    if (stack === undefined) return undefined;
    const placed = placedLabelOf(stack.lines[0]!.id);
    if (placed === undefined) return undefined;
    return { x: placed.x, y: placed.y + stack.at * LINE_HEIGHT, width: stack.lines[stack.at]!.text.length * LABEL_CHAR_WIDTH, height: LABEL_HEIGHT };
  }
}

/** The events an emitter sends to several services of the application: each leaves it through one port of its own. */
function sharedEvents(edges: readonly CrossServiceEdge[]): { readonly fromService: string; readonly eventId: string }[] {
  const receivers = new Map<string, { fromService: string; eventId: string; count: number }>();
  for (const edge of edges) {
    const key = `${edge.fromService}\u0000${edge.eventId}`;
    const known = receivers.get(key) ?? { fromService: edge.fromService, eventId: edge.eventId, count: 0 };
    receivers.set(key, { ...known, count: new Set(edges.filter((other) => other.fromService === edge.fromService && other.eventId === edge.eventId).map((other) => other.toService)).size });
  }
  return [...receivers.values()].filter((event) => event.count > 1).map(({ fromService, eventId }) => ({ fromService, eventId }));
}

function portsOf(service: string, shared: readonly { readonly fromService: string; readonly eventId: string }[]): Partial<ElkNode> {
  const own = shared.flatMap((event, index) => (event.fromService === service ? [{ id: `port:${index}`, width: 1, height: 1, layoutOptions: { 'elk.port.side': 'SOUTH' } }] : []));
  return own.length === 0 ? {} : { ports: own, layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' } };
}

/**
 * The part the branches of a shared event run together: from their common start, as far as the shortest first run
 * of them, before the first one turns away.
 */
function trunkOf(branches: readonly (readonly ElkPoint[])[]): ElkPoint[] {
  const start = branches[0]?.[0];
  if (start === undefined) return [];
  const reach = (points: readonly ElkPoint[]): number => (points.length < 2 ? 0 : Math.hypot(points[1]!.x - start.x, points[1]!.y - start.y));
  const shortest = branches.reduce((best, points) => (reach(points) < reach(best) ? points : best));
  return shortest.length < 2 ? [start] : [start, shortest[1]!];
}

/** The question an ambiguous call leads to, in the words of both languages: `? 2 services`. */
export function doubtText(count: number): string {
  return `? ${count} services`;
}

/** The emitter a receiver declares, or a question when it names none. */
export function sourceLabel(group: { readonly producer?: string }): string {
  return group.producer ?? '?';
}

/** The first event an arrow from outside carries, and how many more: the click tells all. */
function incomingLabel(group: { readonly eventIds: readonly string[] }, push: boolean): string {
  const more = group.eventIds.length > 1 ? ` +${group.eventIds.length - 1}` : '';
  return `${push ? PUSH_MARK : ''}${group.eventIds[0] ?? ''}${more}`;
}

function pathThrough(points: readonly ElkPoint[]): string {
  return points.map((point, at) => `${at === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

/** The box where the events of one emitter that nobody receives end. */
function nowhereId(emitter: string): string {
  return `nowhere:${emitter}`;
}

function callerId(index: number): string {
  return `caller:?:${index}`;
}

export const UNKNOWN_CALLER = '?';

/** The first route an HTTP arrow carries, and how many more: cut short, the click tells all. */
function routesLabel(routes: readonly HttpRoute[]): string {
  const more = routes.length > 1 ? ` +${routes.length - 1}` : '';
  const first = `${routes[0]?.method ?? ''} ${routes[0]?.path ?? ''}`;
  const room = ROUTE_LABEL_LENGTH - more.length;
  return `${first.length > room ? `${first.slice(0, room - 1)}…` : first}${more}`;
}

/** A route as an arrow names it, cut where the label would widen the map. */
export function routeName(route: HttpRoute): string {
  const written = `${route.method} ${route.path}`;
  return written.length > ROUTE_LABEL_LENGTH ? `${written.slice(0, ROUTE_LABEL_LENGTH - 1)}…` : written;
}

/** The lines an arrow names its routes on: a hidden route lit takes the place of one shown, so the widest of all counts. */
function routeStackLabel(routes: readonly HttpRoute[]): ElkLabel {
  const lines = Math.min(routes.length, ROUTES_SHOWN) + (routes.length > ROUTES_SHOWN ? 1 : 0);
  const widest = Math.max(...routes.map((route) => routeName(route).length), routes.length > ROUTES_SHOWN ? MORE_LINE_LENGTH : 0);
  return { text: routes.map(routeName).join('\n'), width: widest * LABEL_CHAR_WIDTH, height: (lines - 1) * LINE_HEIGHT + LABEL_HEIGHT };
}
