import { decodeBody } from './body-decoding';
import { requestHeaders, type RequestHeaders } from './request-headers';
import type { ServedFile, ServedFileFacts } from './served-file';

export interface RecordedRequest {
  readonly url: string;
  /**
   * The address the application called, when a mount point shortened `url` to the route its operations declare. What
   * the report shows: the shortened one keeps the origin of a browser's call, an address no one called.
   */
  readonly calledUrl?: string;
  readonly method: string;
  /**
   * The body, never parsed by hand in a callback: JSON under a JSON type, text under another declared type, and
   * without a type JSON when it parses, text otherwise.
   */
  readonly body: unknown;
  /** The body exactly as it left, for a comparison to the byte (a signature, a literal template). */
  readonly bodyText: string;
  /**
   * The response the stub served — what the application **received**.
   *
   * Absent when the journal does not carry it. The other half of the exchange: a
   * request shows what the app asked for, the response what it got back — enough
   * to read a query ("got 200, this body") as much as a write.
   */
  readonly responseStatus?: number;
  readonly responseBody?: unknown;
  readonly responseBodyText?: string;
  readonly responseFile?: ServedFileFacts;
  /** Names in lowercase; a credential (`authorization`, `cookie`) is readable here but masked when serialized. */
  readonly headers: RequestHeaders;
  /** The `Host` header: which service the call was meant for, when several share one mock server. */
  readonly host?: string;
  /** Whether a mock answered it, and which one; absent where the journal does not say. */
  readonly matched?: boolean;
  readonly servedBy?: { readonly id: string; readonly name?: string };
  /** The mount point it reached, read without its prefix; absent at the root of the shared mock server. */
  readonly mountedAt?: string;
}

/** A request as a journal saw it: its texts, and the types they were announced under. */
export type SeenRequest = Omit<RecordedRequest, 'body' | 'responseBody' | 'headers'> & {
  readonly headers?: Readonly<Record<string, string>>;
  readonly contentType?: string;
  readonly responseContentType?: string;
};

/**
 * Decoded when read: a body announced as JSON that is not fails the step that reads it, not the reading of the
 * whole journal.
 */
export function recordedRequest(seen: SeenRequest): RecordedRequest {
  const { contentType, responseContentType, headers, ...request } = seen;
  const decoded = Object.defineProperty({ ...request, headers: requestHeaders(headers) }, 'body', {
    enumerable: true,
    get: () => decodeBody(request.bodyText, contentType),
  });
  if (request.responseBodyText === undefined) return decoded as RecordedRequest;
  const responseText = request.responseBodyText;
  return Object.defineProperty(decoded, 'responseBody', {
    enumerable: true,
    get: () => decodeBody(responseText, responseContentType),
  }) as RecordedRequest;
}

/** A recorded call with some fields changed: a spread would decode its bodies, and fail on one the service sent wrong. */
export function recordedRequestWith(request: RecordedRequest, changes: Partial<RecordedRequest>): RecordedRequest {
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(request), ...Object.getOwnPropertyDescriptors(changes) }) as RecordedRequest;
}

/** Why a recorded call's body cannot be read, or undefined when it can. */
export function unreadableBodyReason(request: RecordedRequest): string | undefined {
  try {
    void request.body;
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The same constraint sets the mock and identifies the received call. */
export interface StubDefinition {
  name: string;
  priority?: number;
  match: {
    method: string;
    path: string;
    /** `matches`: partial match, somewhere in the body. `equals`: the body is this JSON, array order ignored. */
    body?: { matches?: readonly Record<string, unknown>[]; equals?: Record<string, unknown> };
    headers?: Readonly<Record<string, string>>;
  };
  /** The parameters whose value is fixed; the rest of the path and query stays free. */
  where?: Readonly<Record<string, string>>;
  response: { status: number; body?: unknown; file?: ServedFile };
  /** Served only once a write it names was accepted: the read an application makes after writing. */
  after?: AfterWrite;
  /**
   * A stub built on the one of its name touches it up and keeps its rank. Any other becomes the last posed, so that
   * it covers what was posed since: a whole API put down answers for a resource mocked before.
   */
  keepsPlace?: boolean;
}

export interface AfterWrite {
  /** The write whose accepted call brings the answer in: its route, and the values that call must carry. */
  readonly write: { readonly match: StubDefinition['match']; readonly where?: Readonly<Record<string, string>> };
  /** The stub this one takes over from once the write is accepted. */
  readonly replaces: string;
  /** The next answer, from what the read answers this request without it (and each write before) and the write accepted. */
  readonly rule?: (served: unknown, write: RecordedRequest) => unknown;
}

/**
 * Transport-neutral (method, path, body, response), never the WireMock mapping format: `WiremockDriver` and the browser
 * driver both implement it, which keeps `Systems.ExternalApi` agnostic of the transport.
 */
export interface ExternalApiDriver {
  /** Once before the first scenario; no-op without a baseline. */
  loadBaseline(): Promise<void>;
  /**
   * Once every system is open, before the first scenario: a call that arrives before it is not recorded, and a scenario
   * that places no mock would read none. Absent where the journal records every call from the start (WireMock).
   */
  startRecordingCalls?(): Promise<void>;
  /** Sets or replaces. */
  stub(stub: StubDefinition): Promise<void>;
  /** `undefined` when none, for the `prev` accumulation. */
  placed(name: string): unknown;
  recorded(name: string): Promise<RecordedRequest[]>;
  /** Every mock included: an operation tells its calls apart by its pattern. */
  everything(): Promise<RecordedRequest[]>;
  /** Every mock the server holds, as the server writes it, the suite's own included; none where it cannot list them. */
  mappings?(): Promise<readonly Readonly<Record<string, unknown>>[]>;
  /** The mock server's address, when the driver knows it. */
  readonly address?: string;
  /**
   * Set when a mount point puts the backend under a path or on a server of its own.
   * @internal
   */
  readonly mount?: BackendMount;
}

/** @internal */
export interface BackendMount {
  readonly server: ExternalApiDriver;
  pathOnServer(path: string): string;
  /** A call of the server as the backend's operations declare its route, the prefix taken off. */
  asDeclared(request: RecordedRequest): RecordedRequest;
}
