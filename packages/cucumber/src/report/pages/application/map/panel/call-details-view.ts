import type { ApplicationExchanges } from '../../../../../model/judgements/application/application-exchanges';
import type { ChainLinePiece } from './panel-reading';
import type { CallSample } from '../../../../../model/facts/run/call-samples';
import { compactChain, type ChainBranch } from '../../../../../model/judgements/application/crossing-scenarios';
import { exchangeGeometry, sourceLabel, type DrawnCall } from '../drawing/exchange-geometry';
import { NO_HTTP, type ApplicationHttp, type ExpectedRoute, type FlowHop } from '../../../../../model/judgements/application/http-links';
import { callProofOf, isNeverCalled, routeVerdictOf } from '../../../../../model/judgements/application/map-judgements';
import type { ProjectMark } from '../../../../ui/components/project-mark';
import { catalogText, type ViewText } from '../../../../../support/view-text';

/** What a click on an HTTP arrow tells: who calls whom, each route with what the run saw of it. */
export interface CallDetail<Text = ViewText> {
  readonly title: string;
  readonly caller: string;
  readonly said: readonly Text[];
  /** How reliable the link between the two services is, by what joins them. */
  readonly proof?: { readonly level: string; readonly reliability: Text; readonly method: Text; readonly said: Text };
  readonly routes: readonly RouteShown<Text>[];
  readonly loose: boolean;
  /** The flow a call along the arrow starts, each step on the arrow it takes. */
  readonly flow?: readonly FlowStep<Text>[];
}

/** A route of an HTTP arrow as the panel lists it: in words, with requests the run recorded on it, to open. */
export interface RouteShown<Text = ViewText> {
  readonly text: Text;
  readonly samples: readonly CallSample[];
  /** Whether the called service's own tests play it; absent when its run does not tell. */
  readonly verdict?: 'played' | 'unplayed' | 'unmeasured';
  readonly neverCalled?: true;
}

/**
 * A step of a flow as a page shows it, how deep and in words: a call on its arrow with its route (`GET /products/:sku`),
 * or an event on the event arrow it takes.
 */
export type FlowStep<Text = ViewText> = CallStep<Text> | EventStep<Text>;

export interface CallStep<Text = ViewText> {
  readonly arrow: number;
  readonly depth: number;
  readonly route: string;
  readonly text: Text;
}

export interface EventStep<Text = ViewText> {
  readonly event: { readonly fromService: string; readonly toService: string; readonly eventId: string };
  readonly depth: number;
  readonly text: Text;
}

/** What a click on an arrow from outside tells: who receives which events, from which declared emitter, and how. */
export interface IncomingDetail<Text = ViewText> {
  readonly title: string;
  readonly said: readonly Text[];
  readonly eventIds: readonly string[];
}

/** What a click on an arrow from an unknown caller tells: the routes its service plays for a service, and by which scenarios. */
export interface UncalledDetail<Text = ViewText> {
  readonly title: string;
  readonly said: readonly Text[];
  readonly routes: readonly { readonly route: string; readonly scenarios: readonly string[] }[];
}

/** What a click on each HTTP arrow tells, in the order the map draws them: who calls whom, each route with what the run saw of it. */
export function chainLineOf(shape: ChainBranch, marks: ReadonlyMap<string, ProjectMark>): ChainLinePiece[] {
  const apart = '\u0001';
  return compactChain(shape, (name) => `${apart}${name}${apart}`)
    .split(apart)
    .flatMap((part, at): ChainLinePiece[] => {
      if (at % 2 === 0) return part === '' ? [] : [{ text: part }];
      const mark = marks.get(part);
      return [mark === undefined ? { text: part } : { mark }];
    });
}

export function callDetailsOf(exchanges: ApplicationExchanges): CallDetail[] {
  const http = exchanges.http ?? NO_HTTP;
  const { calls } = exchangeGeometry(exchanges);
  return calls.map((call, index) => ({ ...callDetail(call, http.spread), flow: (http.flows[index] ?? []).map((hop) => flowStep(hop, calls)) }));
}

/**
 * What leads to each event arrow, by its key `from|event|to`: each path from its origin to the arrow, told
 * step by step. An arrow nothing leads to has none: the arrow alone says nothing more than itself.
 */
export function causeDetailsOf(exchanges: ApplicationExchanges): Record<string, FlowStep[][]> {
  const causes = exchanges.http?.causes ?? [];
  const { calls } = exchangeGeometry(exchanges);
  return Object.fromEntries(
    exchanges.edges.flatMap((edge, index) => {
      const paths = (causes[index] ?? []).filter((path) => path.length > 1).map((path) => path.map((hop) => flowStep(hop, calls)));
      return paths.length === 0 ? [] : [[`${edge.fromService}|${edge.eventId}|${edge.toService}`, paths]];
    }),
  );
}

/** What a click on an arrow from outside tells: who receives which events, from which declared emitter, and how. */
export function incomingDetailsOf(exchanges: ApplicationExchanges): IncomingDetail[] {
  const fronts = new Set(exchanges.services.filter((service) => service.front === true).map((service) => service.name));
  const services = new Set(exchanges.services.map((service) => service.name));
  return (exchanges.incoming ?? []).map((group) => {
    const to = { to: group.toService };
    const declared = group.producer === undefined ? undefined : { ...to, producer: group.producer };
    return {
      title: `${sourceLabel(group)} → ${group.toService}`,
      said: [
        catalogText('exchange.incoming.said', to),
        declared === undefined
          ? catalogText('exchange.incoming.unknown', to)
          : catalogText(services.has(declared.producer) ? 'exchange.incoming.producerInside' : 'exchange.incoming.producer', declared),
        ...(fronts.has(group.toService) ? [catalogText('exchange.incoming.push', to)] : []),
      ],
      eventIds: group.eventIds,
    };
  });
}

function flowStep(hop: FlowHop, calls: readonly DrawnCall[]): FlowStep {
  const reached = (step: string): ViewText =>
    hop.useCases.length === 0
      ? step
      : catalogText('exchange.flow.reached', { step, useCases: catalogText('exchange.flow.useCases', { names: hop.useCases.join(', ') }) });
  if ('eventId' in hop) {
    const event = { fromService: hop.fromService, toService: hop.toService, eventId: hop.eventId };
    return { event, depth: hop.depth, text: reached(`${hop.fromService} → ${hop.toService} · ${hop.eventId}`) };
  }
  const arrow = calls[hop.arrow]!;
  const route = `${hop.route.method} ${hop.route.path}`;
  return { arrow: hop.arrow, depth: hop.depth, route, text: reached(`${arrow.fromService} → ${arrow.toService ?? arrow.system ?? ''} · ${route}`) };
}

/** What a click on an HTTP arrow tells: who calls whom, each route with what the run saw of it. */
function callDetail(call: DrawnCall, spread: ApplicationHttp['spread']): CallDetail {
  const systems = [...new Set(call.routes.map((route) => route.system))];
  const routes = call.routes.map((route) => routeShown(route, call));
  if (call.kind === 'ambiguous') {
    return {
      title: `${call.fromService} → ?`,
      caller: call.fromService,
      said: [catalogText('exchange.ambiguous.call', { from: call.fromService, servers: (call.candidates ?? []).join(', ') })],
      routes,
      loose: true,
    };
  }
  if (call.toService === undefined) {
    return {
      title: call.system ?? '',
      caller: call.fromService,
      said: [
        catalogText(call.sure !== false ? 'exchange.detail.outside' : 'exchange.detail.outsideUnsure', { from: call.fromService, system: call.system ?? '' }),
      ],
      routes,
      loose: true,
    };
  }
  const said = [
    catalogText('exchange.detail.call', { from: call.fromService, to: call.toService, systems: systems.join(', ') }),
    ...(call.kind === 'suspect' ? [catalogText('exchange.detail.suspect', { from: call.fromService, to: call.toService })] : []),
    ...spread
      .filter((system) => system.fromService === call.fromService && systems.includes(system.system))
      .map((system) => catalogText('exchange.detail.spread', { system: system.system, services: system.toServices.join(', ') })),
  ];
  return {
    title: `${call.fromService} → ${call.toService}`,
    caller: call.fromService,
    said,
    routes,
    loose: call.kind === 'suspect',
    proof: callProof(call, call.toService),
  };
}

/**
 * How far an HTTP arrow is proven: the route is in the API the called service declares; whether that service's
 * own tests play it decides how far the caller can rely on it. The bodies are not compared yet.
 */
function callProof(call: DrawnCall, toService: string): NonNullable<CallDetail['proof']> {
  const ends = { from: call.fromService, to: toService };
  const listed = (routes: readonly ExpectedRoute[]): string => routes.map((route) => `${route.method} ${route.path}`).join(', ');
  const proof = callProofOf(call);
  if (proof.level === 'unmeasured') {
    const { routes, why } = proof.unmeasured;
    const said =
      why.cause === 'unrecordedCalls'
        ? catalogText('exchange.proof.route.unrecordedCalls', { ...ends, count: routes.length, routes: listed(routes) })
        : catalogText('exchange.proof.route.partialRun', { ...ends, count: routes.length, routes: listed(routes), played: why.played, total: why.total });
    return { level: 'unmeasured', reliability: catalogText('exchange.proof.level.unmeasured'), method: catalogText('exchange.proof.method.unmeasured'), said };
  }
  if (proof.level === 'route' && proof.by === 'declared') {
    return {
      level: 'route',
      reliability: catalogText('exchange.proof.level.route'),
      method: catalogText('exchange.proof.method.route'),
      said: catalogText('exchange.proof.route', ends),
    };
  }
  if (proof.level === 'route') {
    return {
      level: 'route',
      reliability: catalogText('exchange.proof.level.route'),
      method: catalogText('exchange.proof.method.played'),
      said: catalogText('exchange.proof.route.played', ends),
    };
  }
  return {
    level: 'unplayed',
    reliability: catalogText('exchange.proof.level.name'),
    method: catalogText('exchange.proof.method.declared'),
    said: catalogText('exchange.proof.route.unplayed', { ...ends, count: proof.unplayed.length, routes: listed(proof.unplayed) }),
  };
}

function routeShown(route: ExpectedRoute, call: Pick<DrawnCall, 'unplayed' | 'unmeasured'>): RouteShown {
  const verdict = routeVerdictOf(route, call);
  return {
    text: routeLine(route),
    samples: route.calls?.samples ?? [],
    ...(verdict === undefined ? {} : { verdict }),
    ...(isNeverCalled(route) ? { neverCalled: true } : {}),
  };
}

/** A route with what the run saw of it: nothing more without a run. */
function routeLine(route: ExpectedRoute): ViewText {
  const written = `${route.method} ${route.path}`;
  if (route.calls === undefined) return written;
  if (route.calls.count === 0) return catalogText('exchange.route.never', { route: written });
  return catalogText('exchange.route.played', {
    route: written,
    calls: catalogText('exchange.route.calls', { count: route.calls.count }),
    scenarios: catalogText('exchange.route.scenarios', { count: route.calls.scenarios.length }),
  });
}

/** What a click on an arrow from an unknown caller tells: the routes its service plays for a service, and by which scenarios. */
export function uncalledDetailsOf(exchanges: ApplicationExchanges): UncalledDetail[] {
  return (exchanges.http?.uncalled ?? []).map((group) => ({
    title: `? → ${group.toService}`,
    said: [catalogText('exchange.uncalled.said', { to: group.toService }), catalogText('exchange.uncalled.find')],
    routes: group.routes.map((route) => ({ route: `${route.method} ${route.path}`, scenarios: countedTitlesOf(route.scenarios) })),
  }));
}

/** A scenario's key is `feature:line|title`; the rows of an outline share their title, said once with their count. */
function countedTitlesOf(keys: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const key of keys) {
    const title = key.slice(key.indexOf('|') + 1);
    counts.set(title, (counts.get(title) ?? 0) + 1);
  }
  return [...counts].map(([title, count]) => (count === 1 ? title : `${title} ×${count}`));
}
