import type { ApplicationExchanges } from '../../../../model/judgements/application/application-exchanges';
import { exchangeGeometry, ROUTES_SHOWN } from './drawing/exchange-geometry';

/** An element the map draws, as the page's script reads it once clicked (step 6): what its drawing no longer has to tell. */
export type MapElement =
  | { readonly kind: 'edge'; readonly from: string; readonly to?: string; readonly event: string; readonly key: string; readonly loose: boolean }
  | { readonly kind: 'trunk'; readonly from: string; readonly event: string; readonly edges: readonly string[]; readonly branches: readonly string[] }
  | { readonly kind: 'incoming'; readonly index: number; readonly to: string; readonly producer?: string }
  | { readonly kind: 'uncalled'; readonly index: number; readonly to: string }
  | {
      readonly kind: 'call';
      readonly index: number;
      readonly from: string;
      readonly to?: string;
      readonly system?: string;
      readonly candidates?: readonly string[];
      readonly routes: readonly string[];
      readonly more?: string;
    }
  | { readonly kind: 'route'; readonly call: number; readonly route: string }
  | { readonly kind: 'more'; readonly call: number }
  | {
      readonly kind: 'node';
      readonly service: string;
      readonly links: {
        readonly emits: readonly string[];
        readonly receives: readonly string[];
        readonly calls: readonly string[];
        readonly calledBy: readonly string[];
      };
    };

/** The elements of the map by their ids, and the ids the page's script looks up. */
export interface MapElements {
  readonly elements: Readonly<Record<string, MapElement>>;
  readonly index: {
    readonly edges: Readonly<Record<string, string>>;
    readonly emitted: Readonly<Record<string, string>>;
    readonly events: Readonly<Record<string, string>>;
    readonly loose: Readonly<Record<string, string>>;
    readonly calls: readonly string[];
    readonly routes: Readonly<Record<string, string>>;
    readonly nodes: Readonly<Record<string, string>>;
    readonly uncalled: readonly string[];
  };
}

export function mapElementsOf(exchanges: ApplicationExchanges): MapElements {
  const { nodes, arrows, calls, incoming, uncalled, trunks } = exchangeGeometry(exchanges);
  const elements: Record<string, MapElement> = {};
  const index = {
    edges: {} as Record<string, string>,
    emitted: {} as Record<string, string>,
    events: {} as Record<string, string>,
    loose: {} as Record<string, string>,
    routes: {} as Record<string, string>,
    nodes: {} as Record<string, string>,
  };
  const firstOnly = (table: Record<string, string>, key: string, id: string): void => {
    if (!(key in table)) table[key] = id;
  };
  arrows.forEach((arrow, at) => {
    const id = mapElementId('edge', at);
    const key = `${arrow.fromService}|${arrow.eventId}|${arrow.toService}`;
    elements[id] = {
      kind: 'edge',
      from: arrow.fromService,
      ...(arrow.toService === undefined ? {} : { to: arrow.toService }),
      event: arrow.eventId,
      key,
      loose: arrow.loose,
    };
    firstOnly(index.edges, key, id);
    firstOnly(index.emitted, `${arrow.fromService}|${arrow.eventId}`, id);
    firstOnly(index.events, arrow.eventId, id);
    if (arrow.loose) firstOnly(index.loose, `${arrow.fromService}|${arrow.eventId}`, id);
  });
  trunks.forEach((trunk, at) => {
    const edges = arrows.flatMap((arrow, rank) => (arrow.fromService === trunk.fromService && arrow.eventId === trunk.eventId ? [rank] : []));
    elements[mapElementId('trunk', at)] = {
      kind: 'trunk',
      from: trunk.fromService,
      event: trunk.eventId,
      edges: edges.map((rank) => mapElementId('edge', rank)),
      branches: edges.filter((rank) => arrows[rank]!.toService !== undefined).map((rank) => mapElementId('edge', rank)),
    };
  });
  incoming.forEach((arrow, at) => {
    elements[mapElementId('incoming', at)] = {
      kind: 'incoming',
      index: at,
      to: arrow.toService,
      ...(arrow.producer === undefined ? {} : { producer: arrow.producer }),
    };
  });
  uncalled.forEach((arrow, at) => {
    elements[mapElementId('uncalled', at)] = { kind: 'uncalled', index: at, to: arrow.toService };
  });
  calls.forEach((call, at) => {
    const stacked =
      call.routes.length >= 2 ? call.routes.map((route, rank) => ({ id: mapElementId('route', at, rank), route: `${route.method} ${route.path}` })) : [];
    stacked.forEach(({ id, route }) => {
      elements[id] = { kind: 'route', call: at, route };
      index.routes[`${at}|${route}`] = id;
    });
    const more = call.routes.length > ROUTES_SHOWN ? mapElementId('more', at) : undefined;
    if (more !== undefined) elements[more] = { kind: 'more', call: at };
    elements[mapElementId('call', at)] = {
      kind: 'call',
      index: at,
      from: call.fromService,
      ...(call.toService === undefined ? {} : { to: call.toService }),
      ...(call.system === undefined ? {} : { system: call.system }),
      ...(call.candidates === undefined ? {} : { candidates: call.candidates }),
      routes: stacked.map(({ id }) => id),
      ...(more === undefined ? {} : { more }),
    };
  });
  nodes.forEach((node, at) => {
    const id = mapElementId('node', at);
    const ofEdges = (end: (arrow: (typeof arrows)[number]) => string | undefined) =>
      arrows.flatMap((arrow, rank) => (end(arrow) === node.name ? [mapElementId('edge', rank)] : []));
    const ofCalls = (end: (call: (typeof calls)[number]) => string | undefined) =>
      calls.flatMap((call, rank) => (end(call) === node.name ? [mapElementId('call', rank)] : []));
    elements[id] = {
      kind: 'node',
      service: node.name,
      links: {
        emits: ofEdges((arrow) => arrow.fromService),
        receives: [
          ...ofEdges((arrow) => arrow.toService),
          ...incoming.flatMap((arrow, rank) => (arrow.toService === node.name ? [mapElementId('incoming', rank)] : [])),
        ],
        calls: ofCalls((call) => call.fromService),
        calledBy: ofCalls((call) => call.toService),
      },
    };
    index.nodes[node.name] = id;
  });
  return {
    elements,
    index: { ...index, calls: calls.map((_, at) => mapElementId('call', at)), uncalled: uncalled.map((_, at) => mapElementId('uncalled', at)) },
  };
}

const ELEMENT_PREFIXES = { edge: 'e', trunk: 't', incoming: 'i', uncalled: 'u', call: 'c', route: 'r', more: 'm', node: 'n' } as const;

/** The id the map draws an element with, and the page's data tells it by. */
export function mapElementId(kind: MapElement['kind'], rank: number, routeRank?: number): string {
  return `${ELEMENT_PREFIXES[kind]}${rank}${routeRank === undefined ? '' : `.${routeRank}`}`;
}
