import { STREAM_CLOSED, type RunStream } from './run-stream';
import { RunStreamReader } from './run-stream-reader';
import { serverRequest } from '../../../shell/served/server-request';
import type { RunDone } from './run-console-view';
import type { ConsoleEvent, StreamMessage } from './run-console-state';

const ALREADY_RUNNING = 409;

export type NotStarted = 'unreachable' | 'refused';

/** Asks the server for a run, then follows it, or the one already going on; when none goes on, says why. */
export async function requestRun(
  address: string,
  { post = (at) => serverRequest(at, { method: 'POST' }), follow, notStarted }: { readonly post?: (address: string) => Promise<Response>; readonly follow: () => void; readonly notStarted: (because: NotStarted) => void },
): Promise<void> {
  const answer = await post(address).catch(() => undefined);
  if (answer === undefined) notStarted('unreachable');
  else if (answer.ok || answer.status === ALREADY_RUNNING) follow();
  else notStarted('refused');
}

/** The run's stream: what it already wrote, replayed by the server, then what it writes, until it says it is done. */
export function followRun(
  address: string,
  dispatch: (event: ConsoleEvent) => void,
  running: () => boolean,
  open: (address: string) => RunStream = (at) => new RunStreamReader(at),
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
  stream.onrefusal = () => dispatch({ kind: 'leave' });
  // A stream dropped without its last word (server down, network) still ends the run rather than spinning forever.
  stream.onerror = () => {
    if (running() && stream.readyState === STREAM_CLOSED) finish({ data: '{}' });
  };
}

function parsedOr<T>(data: string, otherwise: T): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    return otherwise;
  }
}
