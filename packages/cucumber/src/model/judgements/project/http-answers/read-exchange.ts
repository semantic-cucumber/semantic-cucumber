import type { CapturedExchange } from '../../../facts/run/execution';
import { servedResponseOf, type ServedResponse } from './served-response';

export interface ReadExchange {
  readonly method: string;
  readonly path: string;
  readonly status?: string;
  readonly request?: string;
  readonly served: ServedResponse;
}

export function readExchangeOf(exchange: CapturedExchange): ReadExchange {
  const answer = answerOf(exchange.response);
  return {
    method: exchange.method,
    path: exchange.path,
    ...(answer.status === undefined ? {} : { status: answer.status }),
    ...(exchange.request === undefined ? {} : { request: exchange.request }),
    served: answer.served,
  };
}

function answerOf(response: string | undefined): { readonly status?: string; readonly served: ServedResponse } {
  if (response === undefined) return { served: { kind: 'uncaptured' } };
  const parsed = parsedResponse(response);
  // A response of another shape stays as the project's transport wrote it.
  if (parsed === undefined) return { served: { kind: 'text', text: response } };
  return { status: String(parsed.status), served: servedResponseOf({ status: parsed.status as number | string, text: parsed.body }) };
}

function parsedResponse(response: string): { readonly status: unknown; readonly body?: unknown } | undefined {
  try {
    const parsed: unknown = JSON.parse(response);
    return typeof parsed === 'object' && parsed !== null && 'status' in parsed ? (parsed as { status: unknown; body?: unknown }) : undefined;
  } catch {
    return undefined;
  }
}
