import type { MessageKey } from '../../../../i18n/catalogs';
import type { ApplicationExchanges } from '../../../../model/judgements/application/application-exchanges';
import type { ArrowProof } from '../../../../model/judgements/application/arrow-proof';
import { doubtText, PUSH_MARK, routeName, ROUTES_SHOWN, sourceLabel, UNKNOWN_CALLER, type ExchangeGeometry, type PlacedBox } from './drawing/exchange-geometry';
import { ambiguousCallsOf, NO_HTTP, type ExpectedRoute, type ApplicationHttp } from '../../../../model/judgements/application/http-links';
import { holesOf } from '../../../../model/judgements/application/map-holes';
import { isNeverCalled, mapFlagsOf, type LinkKind } from '../../../../model/judgements/application/map-judgements';
import { catalogText, type ViewText, type CatalogText } from '../../../../support/view-text';
import { shortNamesOf } from '../../../ui/text/project-short-names';

/** An entry of the map's key: the mark it explains, its words, the nature of link it belongs to. */
export interface LegendItem<Text = ViewText> {
  readonly mark: string;
  readonly text: Text;
  readonly kind?: LinkKind;
}

/** A list of what the map cannot draw, under its title. */
export interface FlagList<Text = ViewText> {
  readonly title: Text;
  readonly lines: readonly Text[];
}

/** What the buttons above the map count, and whether the choice of nature is offered. */
export interface MapButtons {
  readonly flags: number;
  readonly holes: number;
  readonly kinds: boolean;
}

/** A service's box as the map writes it: its name, the line under it, what its hover says. */
export interface ServiceBoxWords<Text = ViewText> {
  readonly name: string;
  readonly sub: Text;
  readonly said: Text;
}

export interface ExchangeMapTexts<Text = ViewText> {
  readonly title: Text;
  readonly arrows: readonly { readonly label: string | null; readonly outside: Text | null }[];
  readonly nowheres: readonly Text[];
  readonly trunks: readonly { readonly label: string | null }[];
  readonly incoming: readonly { readonly title: Text; readonly label: string }[];
  readonly sources: readonly string[];
  readonly uncalled: readonly { readonly title: Text; readonly label: string; readonly caller: string }[];
  readonly calls: readonly {
    readonly label: string | null;
    readonly api: string | null;
    readonly routes: readonly { readonly name: string; readonly written: string; readonly neverCalled: boolean }[];
    readonly more: Text | null;
  }[];
  readonly nodes: readonly (ServiceBoxWords<Text> & { readonly front: Text | null })[];
}

export interface MapKindChoice<Text = ViewText> {
  readonly kind: 'all' | 'http' | 'event';
  readonly label: Text;
}

export interface ApplicationMapBoard<Text = ViewText> {
  readonly kinds: { readonly label: Text; readonly choices: readonly MapKindChoice<Text>[] } | null;
  readonly holes: { readonly count: Text; readonly said: Text } | null;
  readonly flags: { readonly count: number; readonly said: Text } | null;
  readonly legend: readonly LegendItem<Text>[];
  readonly flagLists: readonly FlagList<Text>[];
  readonly zoom: { readonly legend: Text; readonly zoomIn: Text; readonly zoomOut: Text; readonly fit: Text; readonly full: Text; readonly leave: Text };
  readonly close: Text;
  readonly stage: { readonly previous: Text; readonly next: Text; readonly close: Text; readonly key: Text; readonly note: Text; readonly frame: Text };
  readonly drawing: ExchangeMapTexts<Text>;
}

/** Everything the map's section shows as the server draws it; the panels its script fills follow. */
export interface ApplicationMapScreen<Text = ViewText> {
  readonly head: { readonly title: Text; readonly note: Text; readonly clicks: Text };
  readonly empty: Text | null;
  readonly board: ApplicationMapBoard<Text> | null;
}

/** The services the map draws a box for, in the order of the exchanges, so that the home lists them as the application does. */
export function servicesDrawn(exchanges: ApplicationExchanges, nodes: readonly PlacedBox[]): { readonly node: PlacedBox }[] {
  return exchanges.services.flatMap((service) => {
    const node = nodes.find((candidate) => candidate.name === service.name);
    return node === undefined ? [] : [{ node }];
  });
}

/** The application a text names: by its name, or "the application" without one. */
function applicationNamed(application: string | undefined): string | CatalogText {
  return application ?? catalogText('exchange.theApplication');
}

export function exchangeMapTextsOf(exchanges: ApplicationExchanges, geometry: ExchangeGeometry, application?: string): ExchangeMapTexts {
  const fronts = new Set(exchanges.services.filter((service) => service.front === true).map((service) => service.name));
  const emittersOfNowhere = [...new Set(geometry.arrows.flatMap((arrow) => (arrow.nowhere === undefined ? [] : [arrow.fromService])))];
  const sources = [...new Map(geometry.incoming.filter((arrow) => !arrow.fromService).map((arrow) => [`${arrow.source.x},${arrow.source.y}`, arrow])).values()];
  const words = serviceBoxWordsOf(geometry.nodes, application);
  return {
    title: catalogText('exchange.title'),
    arrows: geometry.arrows.map((arrow) => ({
      label: arrow.label === undefined ? null : `${arrow.toService !== undefined && fronts.has(arrow.toService) ? PUSH_MARK : ''}${arrow.eventId}`,
      outside: arrow.loose ? catalogText('exchange.outside') : null,
    })),
    nowheres: emittersOfNowhere.map(() => catalogText('exchange.nowhere')),
    trunks: geometry.trunks.map((trunk) => ({ label: trunk.label === undefined ? null : trunk.label.text })),
    incoming: geometry.incoming.map((arrow) => ({ title: catalogText('exchange.incoming.title', { application: applicationNamed(application) }), label: arrow.label.text })),
    sources: sources.map(sourceLabel),
    uncalled: geometry.uncalled.map((arrow) => ({ title: catalogText('exchange.uncalled.title'), label: arrow.label.text, caller: UNKNOWN_CALLER })),
    calls: geometry.calls.map((call) => ({
      label: call.routes.length > 1 ? null : call.label.text,
      api: call.api === undefined ? null : call.kind === 'ambiguous' ? doubtText(call.candidates?.length ?? 0) : (call.system ?? ''),
      routes: call.routes.length < 2 ? [] : call.routes.map((route) => ({ name: routeName(route), written: `${route.method} ${route.path}`, neverCalled: isNeverCalled(route) })),
      more: call.routes.length < 2 || call.routes.length <= ROUTES_SHOWN ? null : catalogText('exchange.routes.more', { count: call.routes.length - ROUTES_SHOWN }),
    })),
    nodes: servicesDrawn(exchanges, geometry.nodes).map(({ node }) => ({ ...words[geometry.nodes.indexOf(node)]!, front: node.front === true ? catalogText('server.front') : null })),
  };
}

export function applicationMapScreenOf(exchanges: ApplicationExchanges, proofs: readonly ArrowProof[], geometry: ExchangeGeometry, application?: string): ApplicationMapScreen {
  const head = { title: catalogText('exchange.title'), note: catalogText('exchange.note'), clicks: catalogText('exchange.clicks') };
  if (!drawsAnArrow(exchanges)) return { head, empty: catalogText('exchange.none'), board: null };
  const buttons = mapButtonsOf(exchanges);
  const counted = { http: geometry.calls.length + geometry.uncalled.length, event: geometry.arrows.length + geometry.incoming.length };
  return {
    head,
    empty: null,
    board: {
      kinds: buttons.kinds
        ? {
            label: catalogText('exchange.kinds.label'),
            choices: (['all', 'http', 'event'] as const).map((kind) => ({
              kind,
              label: kind === 'all' ? catalogText('exchange.kinds.all') : catalogText('exchange.kinds.counted', { kind: catalogText(`exchange.kinds.${kind}`), count: String(counted[kind]) }),
            })),
          }
        : null,
      holes: buttons.holes === 0 ? null : { count: catalogText('exchange.holes.count', { count: buttons.holes }), said: catalogText('exchange.holes.button', { count: buttons.holes }) },
      flags: buttons.flags === 0 ? null : { count: buttons.flags, said: catalogText('exchange.flags.button', { count: buttons.flags }) },
      legend: mapLegendOf(exchanges, proofs, application),
      flagLists: buttons.flags === 0 ? [] : mapFlagListsOf(exchanges),
      zoom: {
        legend: catalogText('exchange.legend.button'),
        zoomIn: catalogText('exchange.zoom.in'),
        zoomOut: catalogText('exchange.zoom.out'),
        fit: catalogText('exchange.zoom.fit'),
        full: catalogText('exchange.zoom.full'),
        leave: catalogText('exchange.zoom.leave'),
      },
      close: catalogText('applicationBox.close'),
      stage: {
        previous: catalogText('applicationBox.previous'),
        next: catalogText('applicationBox.next'),
        close: catalogText('applicationBox.close'),
        key: catalogText('applicationBox.key'),
        note: catalogText('applicationBox.note'),
        frame: catalogText('applicationBox.frame'),
      },
      drawing: exchangeMapTextsOf(exchanges, geometry, application),
    },
  };
}

function drawsAnArrow(exchanges: ApplicationExchanges): boolean {
  const http = exchanges.http ?? NO_HTTP;
  return [exchanges.edges, exchanges.loose, exchanges.incoming ?? [], http.links, http.outside, http.ambiguous, http.uncalled ?? []].some((arrows) => arrows.length > 0);
}

/** Only a label of several routes greys one: an arrow of a single route says it in its panel. */
function stacksANeverCalledRoute(http: ApplicationHttp): boolean {
  return [...http.links, ...http.outside, ...ambiguousCallsOf(http.ambiguous)].some((call) => call.routes.length > 1 && call.routes.some(isNeverCalled));
}

/** The keys of what the map draws, each only where the map draws what it explains; joined by name only, last. */
export function mapLegendOf(exchanges: ApplicationExchanges, proofs: readonly ArrowProof[], application?: string): LegendItem[] {
  const http = exchanges.http ?? NO_HTTP;
  const item = (mark: string, kind?: LinkKind): LegendItem => ({
    mark,
    text: catalogText(`exchange.legend.${mark}` as MessageKey, { application: applicationNamed(application) }),
    ...(kind === undefined ? {} : { kind }),
  });
  return [
    ...(exchanges.edges.length === 0 ? [] : [item('edge', 'event')]),
    ...(exchanges.loose.length === 0 ? [] : [item('loose', 'event')]),
    ...((exchanges.incoming ?? []).length === 0 ? [] : [item('incoming', 'event')]),
    ...(http.links.length === 0 ? [] : [item('call', 'http')]),
    ...(http.links.some((link) => link.suspect) ? [item('suspect', 'http')] : []),
    ...(http.outside.length === 0 ? [] : [item('outside', 'http')]),
    ...(http.ambiguous.length === 0 ? [] : [item('ambiguous', 'http')]),
    ...((http.uncalled ?? []).length === 0 ? [] : [item('uncalled', 'http')]),
    ...(stacksANeverCalledRoute(http) ? [item('neverCalled', 'http')] : []),
    ...(http.links.some((link) => link.unmeasured !== undefined) ? [item('unmeasuredCall', 'http')] : []),
    ...(exchanges.services.some((service) => service.partner !== undefined) ? [item('partner')] : []),
    ...(exchanges.services.every((service) => service.measured) ? [] : [item('unmeasured')]),
    ...(proofs.some((proof) => proof.level === 'name') ? [{ mark: 'unproven', text: catalogText('exchange.legend.unproven') }] : []),
  ];
}

/** What the map cannot draw: the routes several services serve, never guessed; then the calls it cannot link. */
export function mapFlagListsOf(exchanges: ApplicationExchanges): FlagList[] {
  const { ambiguous, unlinked } = mapFlagsOf(exchanges);
  const listed = (routes: readonly ExpectedRoute[]): string => routes.map((route) => `${route.method} ${route.path}`).join(', ');
  return [
    ...(ambiguous.length === 0
      ? []
      : [
          {
            title: catalogText('exchange.ambiguous.title'),
            lines: ambiguous.map(({ fromService, route, servers }) =>
              catalogText('exchange.ambiguous', { route: `${route.method} ${route.path}`, from: fromService, system: route.system, servers: servers.join(', ') }),
            ),
          },
        ]),
    ...(unlinked.length === 0
      ? []
      : [
          {
            title: catalogText('exchange.unlinked.title'),
            lines: unlinked.map(({ fromService, system, routes }) => catalogText('exchange.unlinked', { from: fromService, service: system, routes: listed(routes) })),
          },
        ]),
  ];
}

export function mapButtonsOf(exchanges: ApplicationExchanges): MapButtons {
  const http = exchanges.http ?? NO_HTTP;
  const { ambiguous, unlinked } = mapFlagsOf(exchanges);
  const hasEvents = exchanges.edges.length > 0 || exchanges.loose.length > 0 || (exchanges.incoming ?? []).length > 0;
  const hasCalls = http.links.length > 0 || http.outside.length > 0 || http.ambiguous.length > 0;
  return { flags: ambiguous.length + unlinked.length, holes: holesOf(exchanges).length, kinds: hasEvents && hasCalls };
}

/** A box names its service shortly, cut where the box ends; a partner says its application, a service its events. */
export function serviceBoxWordsOf(nodes: readonly PlacedBox[], application?: string): ServiceBoxWords[] {
  const shortNames = shortNamesOf(nodes.map((node) => ({ name: node.name, path: node.name })));
  return nodes.map((node) => {
    const shown = shortNames.get(node.name) ?? node.name;
    return { name: shown.length > NAME_LENGTH ? `${shown.slice(0, NAME_LENGTH - 1)}…` : shown, ...boxWords(node, application) };
  });
}

const NAME_LENGTH = 24;

/**
 * What a box says under its name, and over it: a partner its application, a service its events. The name of the
 * application the map belongs to, where there is one, takes the partner's in the hover.
 */
function boxWords(node: PlacedBox, application: string | undefined): { readonly sub: ViewText; readonly said: ViewText } {
  if (node.partner !== undefined) {
    const sub = node.partner.application ?? catalogText('exchange.partner.none');
    return { sub, said: catalogText('exchange.partner', { service: node.name, application: application ?? sub }) };
  }
  const counts = { emits: node.sub.emits, receives: node.sub.receives };
  if (!node.measured) return { sub: catalogText('exchange.unmeasured'), said: node.name };
  if (node.partial !== undefined) {
    return { sub: catalogText('exchange.node.partial', counts), said: catalogText('exchange.partial', { service: node.name, played: node.partial.played, total: node.partial.total }) };
  }
  if (node.unrecordedCalls === true) return { sub: catalogText('exchange.node.unrecordedCalls', counts), said: catalogText('exchange.unrecordedCalls', { service: node.name }) };
  return { sub: catalogText('exchange.node', counts), said: node.name };
}
