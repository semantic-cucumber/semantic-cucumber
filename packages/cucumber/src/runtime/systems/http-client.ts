import type { HttpMethod, HttpResponse, HttpResponseHeaders } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { Presented } from '../actors/authentication';
import { fetchTransport, mediaTypeOf } from './fetch-transport';
import { currentScenarioTraceId, currentTraceparent } from '../../model/scenario-trace';
import { executionLog } from '../observation/execution-log';
import { fillRoute, parameterNames, unnamedParameter, writtenParams, type ParameterNames } from '../route-parameters';
import { recordRequestAnswer } from './request-answers';

// The library assembles the request (route, params, the actor's credentials), the project carries it (`send`): the
// library resolves and delegates, it does not become an HTTP client.

export type { HttpMethod };

/** One incoming route: the same shape as the outgoing calls of an external API (`Operation.query({ match })`). */
export interface HttpRoute {
  readonly method: HttpMethod;
  readonly path: string;
}

/** The route as the report, the console and the errors show it. */
export function displayedRoute(route: HttpRoute): string {
  return `${route.method} ${route.path}`;
}

/** The `path` is concrete. */
export type HttpRequest = Adapters.OutgoingHttpRequest;

export type Send = Adapters.SendRequest;

export type { HttpResponse, HttpResponseHeaders };

export interface HttpConfig {
  readonly baseUrl?: string;
  /** Defaults to fetch on `baseUrl`, the body encoded and read according to its type. */
  readonly send?: Send;
  /** The header carrying the time zone of an actor. */
  readonly timezoneHeader?: string;
}

/** Only what varies: never the route nor the authentication. */
export interface HttpCall {
  readonly params?: Readonly<Record<string, string | number>>;
  /** An object (sent as JSON), a `FormData`, a `URLSearchParams`, bytes, or a string with its `Content-Type`. */
  readonly body?: unknown;
  /** `?page=2` or `page=2`, merged with the actor's own parameters. */
  readonly query?: string;
  /** Added to the actor's; one the actor presents to authenticate cannot be replaced. */
  readonly headers?: Readonly<Record<string, string>>;
  /** An escape hatch for a truly dynamic path: a concrete path, used as is. */
  readonly path?: string;
  /** The response where a redirect leads. Without it the redirect itself is the response, its `location` in the headers. */
  readonly followRedirects?: boolean;
}

type CallWithParameters<Name extends string> = Omit<HttpCall, 'params' | 'path'> &
  (
    | { readonly params: Readonly<Record<Name, string | number>>; readonly path?: never }
    | { readonly path: string; readonly params?: Readonly<Partial<Record<Name, never>>> }
  );

// A route without parameter takes any `HttpCall`: refusing a name there also refused a request prepared as one.
type CallOfRoute<P extends string> = P extends string
  ? [ParameterNames<P>] extends [never]
    ? HttpCall
    : CallWithParameters<ParameterNames<P>>
  : never;

/** A path not written literally (`string`, a template) says nothing of its parameters: the run alone checks them. */
export type CallArguments<P extends string> = {} extends Record<P, 1>
  ? [request?: HttpCall]
  : [ParameterNames<P>] extends [never]
    ? [request?: HttpCall]
    : [request: CallOfRoute<P>];

export interface HttpClient<P extends string = string> {
  /** `B` is the body the route returns, announced by the exec so the observation reads it without `as`. */
  call<B = unknown>(...request: CallArguments<P>): Promise<HttpResponse<B>>;
}

// A value the route has no place for would be dropped: the test would not send what it says.
export function fillPath(path: string, params: Readonly<Record<string, string | number>> = {}): string {
  const unnamed = unnamedParameter(path, params);
  if (unnamed !== undefined) throw unnamedParameterError(path, unnamed);
  return fillRoute(path, params, (name) => new Error(`Missing parameter "${name}" for "${path}".`));
}

function calledPath(route: string, request: HttpCall): string {
  if (request.path === undefined) return fillPath(route, request.params);
  if (Object.keys(request.params ?? {}).length > 0) throw pathBesideParams(route);
  return request.path;
}

function unnamedParameterError(route: string, name: string): Error {
  const named = parameterNames(route);
  const remedy =
    named.length === 0
      ? `Remove params, or send ${name} as a query, as in query: '${name}=…'.`
      : `Write the names of the route, as in params: ${writtenParams(named)}.`;
  return new Error(`http.call on "${route}" was given params.${name}, and the route names no :${name}. ${remedy}`);
}

function pathBesideParams(route: string): Error {
  return new Error(`http.call on "${route}" was given both a path and params. A path is used as written, so remove one of them.`);
}

let transport: { readonly send: Send; readonly timezoneHeader?: string } | undefined;

export function useHttp(config: HttpConfig): void {
  transport = { send: config.send ?? fetchTransport(config.baseUrl ?? ''), timezoneHeader: config.timezoneHeader };
}

/** For tests, which must not contaminate one another. */
export function forgetHttp(): void {
  transport = undefined;
}

/** The actor's authentication and locale are read at call time. */
export function httpClientFor(resolved: HttpRoute, present: () => Promise<Presented>, locale: () => Adapters.Locale = () => ({})): HttpClient {
  return {
    async call<B = unknown>(request: HttpCall = {}): Promise<HttpResponse<B>> {
      if (transport === undefined) throw notConfigured();
      const { credentials: contribution } = await present();
      // The actor's headers come after: a corpus setting its own `traceparent` stays in control.
      const tracing = currentTraceparent();
      const path = calledPath(resolved.path, request);
      const called = `${resolved.method} ${path}`;
      const query = mergedQuery(called, contribution.query, request.query);
      const response = await transport.send({
        method: resolved.method,
        path,
        ...(query === undefined ? {} : { query }),
        headers: overridden(
          { ...localeHeaders(called, locale(), transport.timezoneHeader), ...(tracing !== undefined ? { traceparent: tracing } : {}) },
          withCallHeaders(called, contribution.headers ?? {}, request.headers ?? {}),
        ),
        body: request.body,
        ...(request.followRedirects === undefined ? {} : { followRedirects: request.followRedirects }),
      });
      // OTel does not capture bodies: the library, being the SUT's caller, records them for the diagram's entry arrow.
      const traceId = currentScenarioTraceId();
      if (traceId !== undefined) {
        executionLog.recordRequest(traceId, resolved.method, path, request.body, recordedResponse(response));
        recordRequestAnswer(traceId, response);
      }
      return response as HttpResponse<B>;
    },
  };
}

function localeHeaders(called: string, { language, timezone }: Adapters.Locale, timezoneHeader: string | undefined): Record<string, string> {
  if (timezone !== undefined && timezoneHeader === undefined) {
    throw new Error(
      `"${called}" is made by an actor with a time zone, and the back names no header to send it in. ` +
        "Add it to the infra, as in back({ baseUrl, timezoneHeader: 'Timezone' }).",
    );
  }
  return {
    ...(language === undefined ? {} : { 'Accept-Language': language }),
    ...(timezone === undefined ? {} : { [timezoneHeader!]: timezone }),
  };
}

// HTTP names ignore case: two spellings of one header would both be sent.
function overridden(base: Readonly<Record<string, string>>, over: Readonly<Record<string, string>>): Record<string, string> {
  const written = new Set(Object.keys(over).map((name) => name.toLowerCase()));
  return { ...Object.fromEntries(Object.entries(base).filter(([name]) => !written.has(name.toLowerCase()))), ...over };
}

/** The call's headers after the actor's; one the actor presents to authenticate is not the call's to replace. */
function withCallHeaders(
  called: string,
  actor: Readonly<Record<string, string>>,
  call: Readonly<Record<string, string>>,
): Record<string, string> {
  const presented = new Set(Object.keys(actor).map((name) => name.toLowerCase()));
  const replaced = Object.keys(call).find((name) => presented.has(name.toLowerCase()));
  if (replaced !== undefined) throw replacesAuthentication(called, `the header "${replaced}"`);
  return { ...actor, ...call };
}

/** The actor's parameters, then the call's: the call's query used to drop the actor's API key. */
function mergedQuery(called: string, actorQuery: string | undefined, callQuery: string | undefined): string | undefined {
  const actor = new URLSearchParams(actorQuery ?? '');
  const call = new URLSearchParams(callQuery ?? '');
  const replaced = [...call.keys()].find((name) => actor.has(name));
  if (replaced !== undefined) throw replacesAuthentication(called, `the query parameter "${replaced}"`);
  if (call.size === 0) return queryOf(actorQuery);
  if (actor.size === 0) return queryOf(callQuery);
  return `?${new URLSearchParams([...actor, ...call]).toString()}`;
}

/** As written, a leading `?` added: re-encoding a lone query could change what the SUT reads. */
function queryOf(query: string | undefined): string | undefined {
  if (query === undefined || query === '' || query === '?') return undefined;
  return query.startsWith('?') ? query : `?${query}`;
}

/** The report keeps strings: bytes are told by their size and type, never dumped. */
function recordedResponse(response: HttpResponse): HttpResponse {
  if (!(response.body instanceof Uint8Array)) return response;
  const contentType = response.headers['content-type'];
  const type = mediaTypeOf(typeof contentType === 'string' ? contentType : undefined);
  const size = `${response.body.length} bytes`;
  return { ...response, body: type === undefined ? size : `${size}, ${type}` };
}

function replacesAuthentication(called: string, what: string): Error {
  return new Error(
    `The call ${called} sets ${what}, which the actor presents to authenticate: the report would file this call ` +
      'under an actor who did not make it. To call with other credentials, declare an actor that carries them, ' +
      'or use Actors.Anonymous.',
  );
}

function notConfigured(): Error {
  return new Error(
    'No HTTP transport connected: call initSemantics({ infra: back({ baseUrl }) }). ' +
      '`http.call` cannot send requests without it.',
  );
}
