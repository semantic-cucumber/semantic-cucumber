import { executionLog } from '../observation/execution-log';

const STORE_REQUEST_ANSWERS = Symbol.for('@semantic-cucumber/request-answers');

interface RequestMark {
  readonly traceId: string;
  readonly recorded: number;
}

function requestAnswers(): WeakMap<object, RequestMark> {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_REQUEST_ANSWERS] ??= new WeakMap<object, RequestMark>()) as WeakMap<object, RequestMark>;
}

/** Marked on the very object `call` returned: an act that builds its own response, or keeps one of another scenario, names no request. */
export function recordRequestAnswer(traceId: string, answer: object): void {
  requestAnswers().set(answer, { traceId, recorded: executionLog.snapshotRequests().length - 1 });
}

/** The rank, among the requests of the scenario, of the one whose response the act returned. */
export function requestAnswered(traceId: string, result: unknown): number | undefined {
  const mark = typeof result === 'object' && result !== null ? requestAnswers().get(result) : undefined;
  if (mark === undefined || mark.traceId !== traceId) return undefined;
  return executionLog.snapshotRequests().slice(0, mark.recorded).filter((record) => record.traceId === traceId).length;
}
