import type { RunDone } from './run-console-view';
import type { ConsoleEvent, StreamMessage } from './run-console-state';

/** What the page reads of a run's stream: an `EventSource`, or a fake one in a test. */
export interface RunStream {
  readonly readyState: number;
  onmessage: ((event: { readonly data: string }) => void) | null;
  onerror: (() => void) | null;
  addEventListener(name: string, listener: (event: { readonly data: string }) => void): void;
  close(): void;
}

const CLOSED = 2;

/** Asks the server for a run, then follows it; a request that never reached the server says so instead. */
export async function requestRun(
  address: string,
  { post = (at) => fetch(at, { method: 'POST' }), follow, unreachable }: { readonly post?: (address: string) => Promise<unknown>; readonly follow: () => void; readonly unreachable: () => void },
): Promise<void> {
  try {
    await post(address);
  } catch {
    unreachable();
    return;
  }
  follow();
}

/** The run's stream: what it already wrote, replayed by the server, then what it writes, until it says it is done. */
export function followRun(
  address: string,
  dispatch: (event: ConsoleEvent) => void,
  running: () => boolean,
  open: (address: string) => RunStream = (at) => new EventSource(at) as unknown as RunStream,
): void {
  const stream = open(address);
  const finish = (event: { readonly data: string }) => {
    stream.close();
    dispatch({ kind: 'done', done: parsedOr<RunDone>(event.data, {}) });
  };
  stream.onmessage = (event) => {
    const message = parsedOr<StreamMessage | undefined>(event.data, undefined);
    if (message !== undefined) dispatch({ kind: 'message', message });
  };
  stream.addEventListener('stopping', (event) => dispatch({ kind: 'stopping', forced: Boolean(parsedOr<{ forced?: boolean }>(event.data, {}).forced) }));
  stream.addEventListener('done', finish);
  // A stream dropped without its last word (server down, network) still ends the run rather than spinning forever.
  stream.onerror = () => {
    if (running() && stream.readyState === CLOSED) finish({ data: '{}' });
  };
}

function parsedOr<T>(data: string, otherwise: T): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    return otherwise;
  }
}
