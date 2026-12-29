import { heldByRank } from '../http/stub-ranks';
import type { Adapters } from '../adapters';
import { rememberCache } from '../http/caches';
import { recordedRequest, type ExternalApiDriver, type RecordedRequest, type SeenRequest, type StubDefinition } from '../http/external-api.driver';
import { factsOfServedFile } from '../http/served-file';
import { stubAnswers, type StubbedRequest } from '../http/stub-match';

export interface InterceptedRequestShape {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type InterceptedRequest = Adapters.InterceptedRequest;

export interface InterceptedResponseShape {
  readonly status: number;
  readonly body: string | Uint8Array;
  /** None for an answer without a body. */
  readonly contentType?: string;
}

export type InterceptedResponse = Adapters.InterceptedResponse;

export interface WebSocketRouteHandleShape {
  /** Waits for the application to open the socket, then pushes: the test has nothing to synchronize. */
  send(message: string): Promise<void>;
  /** Each frame the page sends from now on, as text, whichever of its documents opened the socket. */
  onMessage(listener: (frame: string) => void): void;
}

export type WebSocketRouteHandle = Adapters.WebSocketRouteHandle;

export interface BrowserNetworkShape {
  /** Set once, on an open page. `null` lets the call through to the real network. */
  route(handle: (request: InterceptedRequest) => InterceptedResponse | null): Promise<void>;

  /**
   * The application opens a real socket that the interception captures, with no real server: a pushed frame arrives
   * through the application's real `onmessage`, instead of poking in-page listeners.
   */
  routeWebSocket(urlGlob: string): WebSocketRouteHandle;
}

export type BrowserNetwork = Adapters.BrowserNetwork;

interface RecordedByStub {
  /** Absent for a call no stub answered: kept, as WireMock keeps it in its journal. */
  readonly stub?: string;
  readonly request: RecordedRequest;
}

/**
 * The front-end twin of `WiremockDriver`, over the browser's network interception. It carries the matching WireMock
 * does on its side (`stubAnswers`, the same rule) and resets per scenario like WireMock's dynamic mocks.
 */
export class BrowserApiDriver implements ExternalApiDriver {
  private readonly placedStubs = new Map<string, StubDefinition>();
  private readonly bodies = new Map<string, unknown>();
  /** The answers a write brings in, kept out of the matching until an accepted call of that write is served. */
  private readonly afterWrites = new Map<string, StubDefinition>();
  /** Per answer after a write, the accepted calls of that write, in the order they came. */
  private readonly acceptedWrites = new Map<string, RecordedRequest[]>();
  private recordedRequests: RecordedByStub[] = [];
  private routed = false;

  /** @internal */
  static of(network: BrowserNetwork): BrowserApiDriver {
    return new BrowserApiDriver(network);
  }

  private constructor(private readonly network: BrowserNetwork) {
    rememberCache(() => this.reset());
  }

  // No static baseline on a front end.
  async loadBaseline(): Promise<void> {}

  // The page exists by now: the interception is set on it, whether or not a scenario places a mock.
  async startRecordingCalls(): Promise<void> {
    await this.ensureRouted();
  }

  async stub(stub: StubDefinition): Promise<void> {
    const held = stub.after === undefined ? this.placedStubs : this.afterWrites;
    heldByRank(held, stub);
    if (stub.after === undefined) this.bodies.set(stub.name, stub.response.body);
    await this.ensureRouted();
  }

  placed(name: string): unknown {
    return this.bodies.get(name);
  }

  async recorded(name: string): Promise<RecordedRequest[]> {
    return this.recordedRequests.filter((entry) => entry.stub === name).map((entry) => entry.request);
  }

  async everything(): Promise<RecordedRequest[]> {
    return this.recordedRequests.map((entry) => entry.request);
  }

  private reset(): void {
    this.placedStubs.clear();
    this.bodies.clear();
    this.afterWrites.clear();
    this.acceptedWrites.clear();
    this.recordedRequests = [];
  }

  private async ensureRouted(): Promise<void> {
    if (this.routed) return;
    this.routed = true;
    await this.network.route((request) => this.handle(request));
  }

  private handle(request: InterceptedRequest): InterceptedResponse | null {
    const match = this.answerTo(request);
    if (match === undefined) {
      this.recordedRequests.push({ request: recordedRequest(seenOf(request)) });
      return null;
    }

    const file = match.response.file;
    if (file !== undefined) {
      this.record(match, { ...seenOf(request), responseStatus: match.response.status, responseFile: factsOfServedFile(file) });
      return { status: match.response.status, body: file.bytes, contentType: file.contentType };
    }
    const response = bodyResponseOf(match.response.status, match.response.body);
    this.record(match, {
      ...seenOf(request),
      responseStatus: response.status,
      responseBodyText: response.body,
      ...(response.contentType === undefined ? {} : { responseContentType: response.contentType }),
    });
    return response;
  }

  private record(stub: StubDefinition, seen: SeenRequest): void {
    const request = recordedRequest(seen);
    this.recordedRequests.push({ stub: stub.name, request });
    if (stub.after === undefined && stub.response.status >= 200 && stub.response.status < 300) this.acceptWrite(seen, request);
  }

  private acceptWrite(seen: SeenRequest, write: RecordedRequest): void {
    for (const following of this.afterWrites.values()) {
      const awaited = following.after?.write;
      if (awaited === undefined) continue;
      if (!stubAnswers({ name: following.name, match: awaited.match, where: awaited.where ?? {}, response: following.response }, stubbedOf(seen))) continue;
      this.acceptedWrites.set(following.name, [...(this.acceptedWrites.get(following.name) ?? []), write]);
    }
  }

  /**
   * An answer after a write comes first once a write was accepted. Its rule is computed at the read, from what the
   * read would have answered to this very request without it: a Given naming no resource still serves each its own.
   */
  private answerTo(request: InterceptedRequest): StubDefinition | undefined {
    const before = this.matching([...this.placedStubs.values()], request);
    const after = this.matching([...this.afterWrites.values()].filter((stub) => this.acceptedWrites.has(stub.name)), request);
    const rule = after?.after?.rule;
    if (after === undefined || rule === undefined) return after ?? before;
    const body = (this.acceptedWrites.get(after.name) ?? []).reduce((served, write) => rule(served, write), before?.response.body);
    return { ...after, response: { ...after.response, body } };
  }

  /** The highest priority (lowest number) first, then the last posed, as WireMock does. */
  private matching(stubs: readonly StubDefinition[], request: InterceptedRequest): StubDefinition | undefined {
    return [...stubs].reverse().sort((a, b) => (a.priority ?? 1) - (b.priority ?? 1)).find((stub) => stubAnswers(stub, request));
  }
}

function bodyResponseOf(status: number, body: unknown): InterceptedResponse & { readonly body: string } {
  return body === undefined ? { status, body: '' } : { status, body: JSON.stringify(body), contentType: 'application/json' };
}

function stubbedOf(seen: SeenRequest): StubbedRequest {
  return { method: seen.method, url: seen.url, headers: seen.headers ?? {}, body: seen.bodyText };
}

function seenOf(request: InterceptedRequest): SeenRequest {
  const header = Object.keys(request.headers).find((name) => name.toLowerCase() === 'content-type');
  const contentType = header === undefined ? undefined : request.headers[header];
  return { url: request.url, method: request.method, bodyText: request.body, headers: request.headers, ...(contentType === undefined ? {} : { contentType }) };
}
