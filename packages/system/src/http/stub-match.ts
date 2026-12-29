import { bodyMatches } from './body-match';
import { bindingsOf, routePattern } from './route-template';
import type { StubDefinition } from './external-api.driver';

export interface StubbedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/**
 * Whether a stub answers a call, as WireMock decides it from the mapping the library gives it: the
 * browser's interception follows the same rule, or a stub the back refuses would answer in the front.
 */
export function stubAnswers(stub: StubDefinition, request: StubbedRequest): boolean {
  if (stub.match.method.toUpperCase() !== request.method.toUpperCase()) return false;
  const url = new URL(request.url);
  const bindings = bindingsOf(stub.match.path, stub.where ?? {});
  return (
    new RegExp(`^${routePattern(stub.match.path, bindings.path)}$`, 'u').test(url.pathname) &&
    Object.entries(bindings.query).every(([name, value]) => url.searchParams.get(name) === value) &&
    headersMatch(stub.match.headers ?? {}, request.headers) &&
    rawBodyMatches(stub.match.body, request.body)
  );
}

// HTTP header names know no case; their values are compared whole, as WireMock's equalTo does.
function headersMatch(expected: Readonly<Record<string, string>>, sent: Readonly<Record<string, string>>): boolean {
  const byName = new Map(Object.entries(sent).map(([name, value]) => [name.toLowerCase(), value]));
  return Object.entries(expected).every(([name, value]) => byName.get(name.toLowerCase()) === value);
}

export function rawBodyMatches(expected: StubDefinition['match']['body'], rawBody: string): boolean {
  if (expected === undefined || (expected.equals === undefined && !expected.matches?.length)) return true;
  let body: unknown;
  try {
    body = JSON.parse(rawBody === '' ? 'null' : rawBody);
  } catch {
    return false;
  }
  if (expected.equals !== undefined && !sameJson(body, expected.equals)) return false;
  return (expected.matches ?? []).every((motif) => bodyMatches(body, motif));
}

/** WireMock's `equalToJson` with `ignoreArrayOrder`: the same fields, no more, arrays compared as multisets. */
function sameJson(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return Array.isArray(actual) && sameItems(actual, expected);
  if (typeof expected === 'object' && expected !== null) {
    if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) return false;
    const actualRecord = actual as Record<string, unknown>;
    const expectedRecord = expected as Record<string, unknown>;
    const keys = Object.keys(expectedRecord);
    return keys.length === Object.keys(actualRecord).length && keys.every((key) => key in actualRecord && sameJson(actualRecord[key], expectedRecord[key]));
  }
  return actual === expected;
}

function sameItems(actual: readonly unknown[], expected: readonly unknown[]): boolean {
  if (actual.length !== expected.length) return false;
  const unmatched = [...actual];
  return expected.every((item) => {
    const index = unmatched.findIndex((candidate) => sameJson(candidate, item));
    if (index === -1) return false;
    unmatched.splice(index, 1);
    return true;
  });
}
