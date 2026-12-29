import { publishedSentText } from '../../core/unreadable-text';
import { withoutSecrets } from '../../core/sensitive-values';
import { writtenFilter } from '../body-match';
import { rawBodyMatches } from '../stub-match';
import { JournalObservable } from '../../core/journal';
import { unreadableBodyReason, type ExternalApiDriver, type RecordedRequest } from '../external-api.driver';
import { receivedCall, type ReceivedCall } from '../received-call';
import type { ObservableForm } from '../../core/system';
import type { StubsResolver, OperationDefinition, OutboundFamily, OperationDeclarations } from './operation-types';
import { pathnameOf, pathParameters, pathPattern } from './paths';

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

export async function recognisedCallsOf(definition: OperationDefinition, stubs: ExternalApiDriver): Promise<readonly RecordedRequest[]> {
  return (await onRouteOf(definition, stubs)).filter((request) => bodyMatchesDefinition(definition, request));
}

/**
 * The calls that reached the route without the body its `match` names, said when a check found none of its own:
 * "no call" while the application did call the route, with another template, would cost an hour of debugging.
 */
export async function nearMissesNoteOf(definition: OperationDefinition, stubs: ExternalApiDriver): Promise<string | undefined> {
  const expected = definition.match.body;
  if (expected === undefined) return undefined;
  const onRoute = await onRouteOf(definition, stubs);
  const nearMisses = onRoute.filter((request) => !bodyMatchesDefinition(definition, request));
  if (nearMisses.length === 0) return undefined;
  const unreadable = nearMisses.flatMap((request) => unreadableBodyReason(request) ?? []);
  return [
    `${nearMisses.length} call(s) reached the route without matching the expected body:`,
    ...nearMisses.map((request) => `  ${request.method} ${request.url}`),
    `  expected: ${writtenFilter(withoutSecrets(expected.matches))}`,
    `  received: ${nearMisses.map((request) => publishedSentText(request.bodyText)).join(' · ') || '(empty)'}`,
    ...unreadable.map((reason) => `  unreadable: ${reason}`),
  ].join('\n');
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
 * The calls on the routes of a system's commands that neither a command nor a read naming a body recognises — a mail of a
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
    private readonly readsNamingABody: readonly OperationDefinition[],
    private readonly resolveStubs: StubsResolver,
  ) {
    super();
  }

  protected async entries(): Promise<readonly RecordedRequest[]> {
    return (await this.resolveStubs().everything()).filter(
      (request) =>
        this.commands.some((command) => isOnRoute(command, request)) &&
        ![...this.commands, ...this.readsNamingABody].some((operation) => isOnRoute(operation, request) && bodyMatchesDefinition(operation, request)),
    );
  }
}

/** Calls can escape the commands only through a body filter: without one, every call on a route is recognised. */
export function undeclaredCallsOf(identity: string, declared: OperationDeclarations, resolveStubs: StubsResolver): UndeclaredCalls[] {
  // A read naming no body would claim every call of its route, and no call there would be undeclared any more.
  const readsNamingABody = Object.values(declared)
    .filter((declaration) => declaration.kind === 'query')
    .map((declaration) => declaration.definition)
    .filter((definition) => definition.match.body !== undefined);
  const commands = Object.values(declared)
    .filter((declaration) => declaration.kind === 'command')
    .map((declaration) => declaration.definition);
  if (!commands.some((command) => command.match.body !== undefined)) return [];
  return [new UndeclaredCalls(`${identity}:undeclared`, identity, commands, readsNamingABody, resolveStubs)];
}

/** By the rule of the mock, whatever type the call announces: a served call is a recognised one. */
export function bodyMatchesDefinition(definition: OperationDefinition, request: RecordedRequest): boolean {
  return rawBodyMatches(definition.match.body, request.bodyText);
}
