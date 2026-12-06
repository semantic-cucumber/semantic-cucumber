import { exchangesOf, type ExchangingService, type ServiceEvents, type ServiceExchanges } from './application-exchanges';
import type { ServiceRoutes } from './http-links';

/** A project of the registry outside the application, with what its last run froze. */
export interface PartnerCandidate {
  readonly name: string;
  readonly application?: string;
  readonly exchanges: ServiceExchanges;
}

/**
 * The known partners of an application: the projects outside it that receive or emit one of its events, or
 * alone serve a route it calls, each reduced to those exchanges — the map draws nothing else of them. A project named
 * like one of the application's services is a copy of it, never a partner.
 */
export function partnersOf(services: readonly ExchangingService[], candidates: readonly PartnerCandidate[]): ExchangingService[] {
  const taken = new Set(services.map((service) => service.name));
  const emitted = new Set(services.flatMap((service) => service.events?.emitted ?? []));
  const received = new Set(services.flatMap((service) => (service.events?.received ?? []).map((event) => event.id)));
  const reduced: ExchangingService[] = [];
  for (const candidate of candidates) {
    if (taken.has(candidate.name)) continue;
    taken.add(candidate.name);
    reduced.push(reducedPartner(candidate, emitted, received));
  }
  const linked = exchangesOf([...services, ...reduced]);
  const reached = new Set([...linked.edges.flatMap((edge) => [edge.fromService, edge.toService]), ...(linked.http?.links ?? []).map((link) => link.toService)]);
  return reduced.filter((partner) => reached.has(partner.name));
}

function reducedPartner(candidate: PartnerCandidate, emitted: ReadonlySet<string>, received: ReadonlySet<string>): ExchangingService {
  const events = candidate.exchanges.events === undefined ? undefined : reducedEvents(candidate.exchanges.events, emitted, received);
  const http = candidate.exchanges.http?.served === undefined ? undefined : servedOnly(candidate.exchanges.http);
  return {
    name: candidate.name,
    partner: candidate.application === undefined ? {} : { application: candidate.application },
    ...(events === undefined ? {} : { events }),
    ...(http === undefined ? {} : { http }),
  };
}

/** What it emits that the application receives, what it receives that the application emits. */
function reducedEvents(events: ServiceEvents, emitted: ReadonlySet<string>, received: ReadonlySet<string>): ServiceEvents {
  return { name: events.name, emitted: events.emitted.filter((id) => received.has(id)), received: events.received.filter((event) => emitted.has(event.id)) };
}

/** The routes it serves, none it calls: where it calls further is its own application's map. */
function servedOnly(http: ServiceRoutes): ServiceRoutes {
  return {
    expected: [],
    ...(http.served === undefined ? {} : { served: http.served }),
    ...(http.useCases === undefined ? {} : { useCases: http.useCases }),
    ...(http.played === undefined ? {} : { played: http.played }),
  };
}
