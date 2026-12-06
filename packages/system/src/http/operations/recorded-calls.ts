import { bodyContains } from '../body-match';
import { JournalObservable } from '../../core/journal';
import type { ExternalApiDriver, RecordedRequest } from '../external-api.driver';
import { receivedCall, type ReceivedCall } from '../received-call';
import type { ObservableForm } from '../../core/system';
import type { StubsResolver, OperationDefinition, OutboundFamily, OperationDeclarations } from './operation-types';
import { pathnameOf, pathParameters, pathPattern } from './paths';

export async function recordedAll(
  operationName: string,
  definition: OperationDefinition,
  stubs: ExternalApiDriver,
): Promise<readonly RecordedRequest[]> {
  return stubs.recorded(definition.stub ?? operationName);
}

export function parametersOfRequest(
  definition: OperationDefinition,
  request: RecordedRequest,
): Record<string, string> {
  const url = new URL(request.url, 'http://x');
  const query = Object.fromEntries(
    (definition.query ?? []).map((name) => [name, url.searchParams.get(name) ?? '']),
  );
  return { ...query, ...pathParameters(definition.match.path, url.pathname) };
}

export function callOfRequest(definition: OperationDefinition, request: RecordedRequest): ReceivedCall {
  const url = new URL(request.url, 'http://x');
  const query = Object.fromEntries(
    (definition.query ?? []).flatMap((name) => {
      const value = url.searchParams.get(name);
      return value === null ? [] : [[name, value]];
    }),
  );
  return receivedCall(request, pathParameters(definition.match.path, url.pathname), query);
}

export async function onRouteOf(
  definition: OperationDefinition,
  stubs: ExternalApiDriver,
): Promise<RecordedRequest[]> {
  return (await stubs.everything()).filter((request) => isOnRoute(definition, request));
}

function isOnRoute(definition: OperationDefinition, request: RecordedRequest): boolean {
  return isCallOn(definition.match, request);
}

/** The method and path pattern an operation's calls are recognised by: `/orders/:orderId/items`. */
export interface ApiRoute {
  readonly method: string;
  readonly path: string;
}

export function isCallOn(route: ApiRoute, request: RecordedRequest): boolean {
  return request.method.toUpperCase() === route.method.toUpperCase() && pathPattern(route.path).test(pathnameOf(request.url));
}

/**
 * The calls on the routes of a system's commands that no command recognises by its body — a mail of a
 * template nobody declared. A leaf of the system's composite: `none()` on the whole counts
 * them, and one nobody checks is denounced under this name. Only the system's own routes are read, so a
 * call is never pinned on the wrong partner.
 */
class UndeclaredCalls extends JournalObservable<RecordedRequest> {
  readonly form: ObservableForm = 'journal';
  readonly kind = 'RequestSent';
  readonly semanticFamily: OutboundFamily = 'call';

  constructor(
    readonly name: string,
    readonly systemKey: string,
    private readonly commands: readonly OperationDefinition[],
    private readonly resolveStubs: StubsResolver,
  ) {
    super();
  }

  protected async entries(): Promise<readonly RecordedRequest[]> {
    return (await this.resolveStubs().everything()).filter(
      (request) =>
        this.commands.some((command) => isOnRoute(command, request)) &&
        !this.commands.some((command) => isOnRoute(command, request) && bodyMatchesDefinition(command, request)),
    );
  }
}

/** Calls can escape the commands only through a body filter: without one, every call on a route is recognised. */
export function undeclaredCallsOf(identity: string, declared: OperationDeclarations, resolveStubs: StubsResolver): UndeclaredCalls[] {
  const commands = Object.values(declared)
    .filter((declaration) => declaration.kind === 'command')
    .map((declaration) => declaration.definition);
  if (!commands.some((command) => command.match.body !== undefined)) return [];
  return [new UndeclaredCalls(`${identity}:undeclared`, identity, commands, resolveStubs)];
}

export function bodyMatchesDefinition(definition: OperationDefinition, request: RecordedRequest): boolean {
  const expected = definition.match.body;
  if (expected === undefined) return true;

  let body: unknown;
  try {
    body = request.body ?? null;
  } catch {
    return false;
  }

  return expected.contains.every((motif) => bodyContains(body, motif));
}
