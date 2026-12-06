import type { RecordedRequest } from '@semantic-cucumber/system';
import { MAX_SAMPLES, sampleOf } from '../execution-log';
import { isCallOn } from '@semantic-cucumber/system/internal';
import type { MockedRoute } from './undeclared-calls';
import type { StaticCall } from '../../../model/facts/run/observed-run';

export function callsByOperation(calls: readonly RecordedRequest[], routes: readonly MockedRoute[]): StaticCall[] {
  const byCall = new Map<string, { operation?: string; method: string; path: string; count: number; samples: string[] }>();
  for (const call of calls) {
    const operation = declaredOperationOf(routes, call);
    const method = call.method.toUpperCase();
    const path = new URL(call.url, 'http://mock').pathname;
    const key = operation ?? `${method} ${path}`;
    const known = byCall.get(key);
    if (known !== undefined) {
      known.count += 1;
      if (known.samples.length < MAX_SAMPLES) known.samples.push(sampleOf(call));
    } else byCall.set(key, { ...(operation === undefined ? {} : { operation }), method, path, count: 1, samples: [sampleOf(call)] });
  }
  return [...byCall.values()];
}

/** `system:operation` of the declared operation a call is on, at its address. */
export function declaredOperationOf(routes: readonly MockedRoute[], call: RecordedRequest): string | undefined {
  const address = call.mountedAt ?? '';
  const onRoute = routes.filter((candidate) => (candidate.address ?? '') === address && isCallOn(candidate, call));
  // A call is counted once: under the operation whose body it carries, else one its route alone names.
  // A body no operation of the route names is an undeclared call, told by `moved`: under none of them here.
  const route = onRoute.find((candidate) => candidate.carries?.(call) === true) ?? onRoute.find((candidate) => candidate.carries === undefined);
  return route?.system === undefined || route.operation === undefined ? undefined : `${route.system}:${route.operation}`;
}
