import { type ApiRoute, type JournalMark, type RecordedRequest } from '@semantic-cucumber/system';
import { isCallOn, recordedRequest } from '@semantic-cucumber/system/internal';
import type { StepWatcher } from '../observed-steps';
import type { CallTouch, MockPath, MockResponse, MockTouch, Touch } from '../../../model/facts/run/observed-run';

/** A mock as the mock server writes it: an id, what it matches, what it answers. */
export type MockMapping = Readonly<Record<string, unknown>> & { readonly id?: string };

export interface MockServer {
  mappings(): Promise<readonly MockMapping[]>;
}

export interface CallJournal {
  mark(): Promise<JournalMark>;
  since(mark: JournalMark): Promise<readonly RecordedRequest[]>;
}

/** An operation of a declared external API: its system's identity, its name in it, its route. */
export interface DeclaredOperation {
  readonly systemKey: string;
  readonly part: string;
  readonly route: ApiRoute;
  /** A query: a call on it is an input of the act. */
  readonly reads: boolean;
}

const PATH_KINDS: readonly MockPath['kind'][] = ['url', 'urlPath', 'urlPattern', 'urlPathPattern', 'urlPathTemplate'];
const READING_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The mocks a step posted, replaced or removed: every mapping, compared by id from one step to the next. */
export class MockTouches implements StepWatcher {
  private held = new Map<string, MockMapping>();

  constructor(
    private readonly server: MockServer,
    private readonly operations: () => readonly DeclaredOperation[],
    private readonly maxText: number,
  ) {}

  async start(): Promise<void> {
    this.held = await this.read();
  }

  async next(): Promise<readonly Touch[]> {
    const now = await this.read();
    const touched: Touch[] = [];
    for (const [id, mapping] of now) {
      const before = this.held.get(id);
      if (before === undefined) touched.push(this.touchOf('posted', id, mapping));
      else if (JSON.stringify(before) !== JSON.stringify(mapping)) touched.push(this.touchOf('replaced', id, mapping));
    }
    for (const [id, mapping] of this.held) if (!now.has(id)) touched.push(this.touchOf('removed', id, mapping));
    this.held = now;
    return touched;
  }

  private async read(): Promise<Map<string, MockMapping>> {
    const mappings = await this.server.mappings();
    return new Map(mappings.filter((mapping) => typeof mapping.id === 'string').map((mapping) => [mapping.id as string, mapping]));
  }

  private touchOf(change: MockTouch['change'], id: string, mapping: MockMapping): MockTouch {
    const request = (mapping['request'] ?? {}) as Readonly<Record<string, unknown>>;
    const method = typeof request['method'] === 'string' ? request['method'] : 'ANY';
    const path = pathOf(request);
    const matchers = Object.fromEntries(Object.entries(request).filter(([key]) => key !== 'method' && !PATH_KINDS.includes(key as MockPath['kind'])));
    const owner = path === undefined ? undefined : mockOwnerOf(this.operations(), method, path);
    const name = typeof mapping['name'] === 'string' ? { name: mapping['name'] } : {};
    return {
      kind: 'mock',
      change,
      id,
      ...name,
      method,
      ...(path === undefined ? {} : { path }),
      ...(Object.keys(matchers).length === 0 ? {} : { request: matchers }),
      response: responseOf((mapping['response'] ?? {}) as Readonly<Record<string, unknown>>, this.maxText),
      ...(owner ?? {}),
    };
  }
}

/** The calls the mock server received during a step, read in its journal from one step to the next. */
export class CallTouches implements StepWatcher {
  private mark: JournalMark | undefined;

  constructor(
    private readonly journal: CallJournal,
    private readonly operations: () => readonly DeclaredOperation[],
    private readonly maxText: number,
  ) {}

  async start(): Promise<void> {
    this.mark = await this.journal.mark();
  }

  async next(): Promise<readonly Touch[]> {
    const since = this.mark;
    // A journal cleared during the step gives no delta worth saying: the step is left blank, the next ones followed.
    const calls = since === undefined ? [] : await this.journal.since(since).catch(() => []);
    this.mark = await this.journal.mark();
    return this.grouped(calls);
  }

  private grouped(calls: readonly RecordedRequest[]): CallTouch[] {
    const byCall = new Map<string, CallTouch>();
    for (const call of calls) {
      const touch = this.touchOf(call);
      const key = JSON.stringify({ ...touch, count: 0 });
      const known = byCall.get(key);
      byCall.set(key, known === undefined ? touch : { ...known, count: known.count + 1 });
    }
    return [...byCall.values()];
  }

  private touchOf(call: RecordedRequest): CallTouch {
    const url = new URL(call.url, 'http://mock');
    const method = call.method.toUpperCase();
    const query = url.search.slice(1);
    const operation = operationOf(this.operations(), method, url.pathname);
    const owner = operation === undefined ? undefined : { systemKey: operation.systemKey, part: operation.part };
    return {
      kind: 'call',
      ...(call.host === undefined ? {} : { host: call.host }),
      method,
      path: url.pathname,
      ...(query === '' ? {} : { query }),
      ...(call.bodyText === '' ? {} : { body: plainBody(call.bodyText, this.maxText) }),
      ...(call.responseStatus === undefined ? {} : { response: this.responseOfCall(call, call.responseStatus) }),
      count: 1,
      ...(call.servedBy === undefined ? {} : { servedBy: call.servedBy }),
      ...(call.matched === undefined ? {} : { matched: call.matched }),
      reads: operation?.reads ?? READING_METHODS.has(method),
      ...(owner ?? {}),
    };
  }
  private responseOfCall(call: RecordedRequest, status: number): NonNullable<CallTouch['response']> {
    if (call.responseFile !== undefined) return { status, file: call.responseFile };
    return call.responseBodyText === undefined || call.responseBodyText === '' ? { status } : { status, body: plainBody(call.responseBodyText, this.maxText) };
  }

}

function pathOf(request: Readonly<Record<string, unknown>>): MockPath | undefined {
  const kind = PATH_KINDS.find((candidate) => typeof request[candidate] === 'string');
  return kind === undefined ? undefined : { kind, value: request[kind] as string };
}

/** A literal path is a call on the route; a pattern answers the route when it matches a path of that route. */
function mockOwnerOf(operations: readonly DeclaredOperation[], method: string, path: MockPath): { systemKey: string; part: string } | undefined {
  if (path.kind === 'url' || path.kind === 'urlPath') return ownerOf(operations, method, path.value);
  if (path.kind === 'urlPathTemplate') return ownerOf(operations, method, path.value.replace(/\{[^}]+\}/g, 'x'));
  const pattern = patternOf(path.value);
  if (pattern === undefined) return undefined;
  const found = operations.find(
    (operation) => operation.route.method.toUpperCase() === method.toUpperCase() && pattern.test(operation.route.path.replace(/:[^/]+/g, 'x')),
  );
  return found === undefined ? undefined : { systemKey: found.systemKey, part: found.part };
}

function patternOf(source: string): RegExp | undefined {
  try {
    return new RegExp(`^${source}$`);
  } catch {
    return undefined;
  }
}

function operationOf(operations: readonly DeclaredOperation[], method: string, path: string): DeclaredOperation | undefined {
  const call = recordedRequest({ url: path, method, bodyText: '' });
  return operations.find((operation) => isCallOn(operation.route, call));
}

function ownerOf(operations: readonly DeclaredOperation[], method: string, path: string): { systemKey: string; part: string } | undefined {
  const found = operationOf(operations, method, path);
  return found === undefined ? undefined : { systemKey: found.systemKey, part: found.part };
}

function responseOf(response: Readonly<Record<string, unknown>>, maxText: number): MockResponse {
  const status = typeof response['status'] === 'number' ? response['status'] : 200;
  const headers = response['headers'] as Readonly<Record<string, unknown>> | undefined;
  const body =
    response['jsonBody'] !== undefined
      ? { body: response['jsonBody'] }
      : typeof response['body'] === 'string'
        ? { body: plainBody(response['body'], maxText) }
        : typeof response['bodyFileName'] === 'string'
          ? { bodyFile: response['bodyFileName'] }
          : {};
  return { status, ...(headers === undefined ? {} : { headers }), ...body };
}

/** A body as the run model holds it: JSON read as such, a text cut at the limit. */
function plainBody(text: string, maxText: number): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text.length > maxText ? `${text.slice(0, maxText)}… (${text.length} characters)` : text;
  }
}
