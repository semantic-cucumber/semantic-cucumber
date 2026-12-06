import { type Context, type TextMapGetter, type TextMapSetter } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';

/** Confluent delivers headers as an array of single-key objects: `[{ traceparent: Buffer }]`. */
export type KafkaMessageHeaders = ReadonlyArray<Record<string, unknown>>;

function headerValueAsText(value: unknown): string | undefined {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return typeof value === 'string' ? value : undefined;
}

const kafkaHeadersGetter: TextMapGetter<KafkaMessageHeaders | undefined> = {
  keys: (headers) => (headers ?? []).flatMap((header) => Object.keys(header)),
  get: (headers, key) => {
    for (const header of headers ?? []) {
      if (Object.prototype.hasOwnProperty.call(header, key)) return headerValueAsText(header[key]);
    }
    return undefined;
  },
};

// Explicit W3C propagator rather than the global one: the scenario correlation relies on
// `traceparent` specifically, whatever propagators the SUT may have configured.
const traceContextPropagator = new W3CTraceContextPropagator();

const TRACEPARENT = 'traceparent';

const kafkaHeadersSetter: TextMapSetter<Array<Record<string, unknown>>> = {
  set: (headers, key, value) => {
    headers.push({ [key]: value });
  },
};

/**
 * Returns the headers plus the context's `traceparent`. A traceparent already set by the SUT
 * wins: it stays master of its own propagation. Never mutates the SUT's array.
 */
export function withTraceContext(active: Context, headers: unknown): unknown {
  // An unknown shape is the SUT's business: never reshape it.
  if (headers !== undefined && headers !== null && !Array.isArray(headers)) return headers;
  const existing = (headers ?? []) as Array<Record<string, unknown>>;
  if (kafkaHeadersGetter.get(existing, TRACEPARENT) !== undefined) return headers;
  const carried = [...existing];
  traceContextPropagator.inject(active, carried, kafkaHeadersSetter);
  return carried.length === existing.length ? headers : carried;
}

/** Unchanged `base` when no valid traceparent is carried. */
export function extractTraceContext(base: Context, headers: unknown): Context {
  if (!Array.isArray(headers)) return base;
  return traceContextPropagator.extract(base, headers as KafkaMessageHeaders, kafkaHeadersGetter);
}
