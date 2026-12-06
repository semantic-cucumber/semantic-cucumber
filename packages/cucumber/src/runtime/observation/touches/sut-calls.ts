import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { identityOf, type ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import type { ScenarioHookParameter, StepHookParameter } from '../install';

/** A request the test process sent to the application under test. */
export interface SutCall {
  readonly method: string;
  readonly path: string;
}

/** What Node publishes for every outgoing request, whatever client the steps use. */
type OutgoingRequestListener = (method: string, origin: string, path: string) => void;

const HTTP_CHANNEL = 'http.client.request.start';
const FETCH_CHANNEL = 'undici:request:create';

interface HttpRequestMessage {
  readonly request?: { readonly method?: string; readonly protocol?: string; readonly path?: string; getHeader?(name: string): unknown };
}

interface FetchRequestMessage {
  readonly request?: { readonly method?: string; readonly origin?: string; readonly path?: string };
}

/**
 * Listens to Node's diagnostics channels: axios and supertest go through `http`, `fetch` through undici.
 * Observing, not patching: a step written before the library is seen without changing a line of it.
 */
export function listenToOutgoingRequests(listener: OutgoingRequestListener): () => void {
  const onHttp = (message: unknown): void => {
    const request = (message as HttpRequestMessage).request;
    const host = request?.getHeader?.('host');
    if (request?.method === undefined || request.path === undefined || typeof host !== 'string') return;
    listener(request.method, `${request.protocol ?? 'http:'}//${host}`, request.path);
  };
  const onFetch = (message: unknown): void => {
    const request = (message as FetchRequestMessage).request;
    if (request?.method === undefined || request.origin === undefined || request.path === undefined) return;
    listener(request.method, request.origin, request.path);
  };
  subscribe(HTTP_CHANNEL, onHttp);
  subscribe(FETCH_CHANNEL, onFetch);
  return () => {
    unsubscribe(HTTP_CHANNEL, onHttp);
    unsubscribe(FETCH_CHANNEL, onFetch);
  };
}

/**
 * The calls to the application made while a `When` runs. A `Given` that calls the application prepares,
 * it does not test: it stays out. Only the application's origin counts — a stub server is not the subject.
 */
export class SutCallRecorder {
  private origin: string | undefined;
  private recording = false;
  private calls: SutCall[] = [];

  /** Without an address, it keeps nothing until `aimAt`: an infra built later knows the application's only then. */
  constructor(baseUrl?: string) {
    this.origin = baseUrl === undefined ? undefined : normalisedOrigin(baseUrl);
  }

  aimAt(baseUrl: string): void {
    this.origin = normalisedOrigin(baseUrl);
  }

  get aimed(): boolean {
    return this.origin !== undefined;
  }

  /** Whether the running step is an act. */
  during(acting: boolean): void {
    this.recording = acting;
  }

  accept(method: string, origin: string, path: string): void {
    if (!this.recording || this.origin === undefined || normalisedOrigin(origin) !== this.origin) return;
    this.calls.push({ method: method.toUpperCase(), path: path.split('?')[0] ?? path });
  }

  /** The scenario's calls, once each, and a fresh start for the next one. */
  take(): SutCall[] {
    const unique = new Map(this.calls.map((call) => [`${call.method} ${call.path}`, call]));
    this.calls = [];
    this.recording = false;
    return [...unique.values()];
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// `localhost` and `127.0.0.1` are the same application: a suite may write one and its client resolve the other.
function normalisedOrigin(url: string): string {
  try {
    const parsed = new URL(url);
    const host = LOOPBACK.has(parsed.hostname) ? 'localhost' : parsed.hostname;
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    return `${parsed.protocol}//${host}:${port}`;
  } catch {
    return url;
  }
}

/** A step hook's parameter: Cucumber gives the scenario with the step. */
type StepOfScenario = StepHookParameter & ScenarioHookParameter;

export interface SutCallCaptureDependencies {
  readonly recorder: SutCallRecorder;
  readonly beforeStep: (handler: (parameter: StepOfScenario) => void | Promise<void>) => void;
  readonly afterStep: (handler: (parameter: StepOfScenario) => void | Promise<void>) => void;
  readonly record: (scenario: ScenarioIdentity, calls: readonly SutCall[]) => void;
}

/**
 * Opens the recording window on each `When` step and hands its calls over once it ends. Step hooks, not an
 * `After`: Cucumber counts an `After` as a step of every scenario, and the suite's step count would change.
 */
export function installSutCallCapture(deps: SutCallCaptureDependencies): void {
  deps.beforeStep((parameter) => deps.recorder.during(parameter.pickleStep?.type === 'Action'));
  deps.afterStep((parameter) => {
    const calls = deps.recorder.take();
    if (calls.length > 0) deps.record(identityOf(parameter), calls);
  });
}
