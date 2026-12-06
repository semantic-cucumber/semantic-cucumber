import type { HttpRoute } from '../../../analysis/declarations/actions';
import { routeOfCall } from '../../judgements/project/coverage/http-coverage';

/** A request a scenario makes without a use case declaring it: one per route it calls, no use case. */
export interface RawRequestEntry {
  /** `METHOD /path`, the route of the inventory it calls, or the call itself without one. */
  readonly route: string;
  readonly calls: readonly string[];
  readonly scenarios: number;
}

const REQUEST = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)/;

export function rawRequestsOf(calls: readonly string[], scenarios: readonly { readonly actions: readonly string[] }[], inventory: readonly HttpRoute[]): RawRequestEntry[] {
  const callsOf = new Map<string, string[]>();
  for (const call of [...calls].sort()) {
    const route = routeOfRequest(call, inventory);
    callsOf.set(route, [...(callsOf.get(route) ?? []), call]);
  }
  return [...callsOf.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([route, grouped]) => ({ route, calls: grouped, scenarios: scenarios.filter((scenario) => scenario.actions.some((action) => grouped.includes(action))).length }));
}

/** A call written as `METHOD /path`, as a step calls a route no use case names. */
export function isRequest(name: string): boolean {
  return REQUEST.test(name);
}

function routeOfRequest(call: string, inventory: readonly HttpRoute[]): string {
  const request = REQUEST.exec(call);
  const route = request === null ? undefined : routeOfCall({ method: request[1]!, path: request[2]! }, inventory);
  return route === undefined ? call : `${route.method.toUpperCase()} ${route.path}`;
}
