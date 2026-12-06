import type { RunExecution } from './run-models';
import { asCalled } from '../../../model/facts/run/call-samples';
import { readExchangeOf } from '../../../model/judgements/project/http-answers/read-exchange';

/** An exchange the run captured: its status read out of the serialised response, its bodies made readable. */
export function readExchange(exchange: NonNullable<RunExecution['requests']>[number]): { status?: string; request?: string; response?: string } {
  const { status, request, served } = readExchangeOf(exchange);
  const response = served.kind === 'json' || served.kind === 'text' ? served.text : undefined;
  return {
    ...(status === undefined ? {} : { status }),
    ...(request === undefined ? {} : { request: readable(request) }),
    ...(response === undefined ? {} : { response }),
  };
}

/** A JSON payload indented, the JSON strings it nests unfolded too, a call at the address it was made to; anything else as it came. */
export function readable(payload: string): string {
  try {
    return JSON.stringify(unfoldNestedJson(JSON.parse(asCalled(payload))), null, 2);
  } catch {
    return payload;
  }
}

function unfoldNestedJson(value: unknown): unknown {
  if (typeof value === 'string' && /^\s*[[{]/.test(value)) {
    try {
      return unfoldNestedJson(JSON.parse(value));
    } catch {
      return value;
    }
  }
  if (Array.isArray(value)) return value.map(unfoldNestedJson);
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, unfoldNestedJson(nested)]));
  return value;
}
