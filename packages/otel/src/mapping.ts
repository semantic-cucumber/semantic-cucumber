import type { HrTime } from '@opentelemetry/api';
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import type { ReadableSpan } from '@opentelemetry/sdk-trace-base';
import type {
  IoCategory,
  SequenceSpanRecord,
  SequenceSpanStatus,
} from '@semantic-cucumber/sequence-format';

/**
 * Keeps of a span only what makes a sequence-diagram arrow (when, in what order, of what nature, towards what target),
 * the nature derived from OTel semantic conventions rather than guessed.
 */

/** Not `ReadableSpan` itself: these fields keep the projection pure and testable without building a whole OTel span. */
export interface SpanFields {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: SpanKind;
  startTime: HrTime;
  endTime: HrTime;
  statusCode: SpanStatusCode;
  attributes: Record<string, unknown>;
  /** Spots duplicate instrumentations. */
  scopeName?: string;
}

/** Stable and legacy keys: a SUT may carry either. */
const HTTP_METHOD_KEYS = ['http.request.method', 'http.method'] as const;
// An outgoing call targets an absolute URL; an incoming one is described by the route the server received.
const HTTP_OUT_TARGET_KEYS = ['url.full', 'http.url', 'http.target'] as const;
const HTTP_IN_TARGET_KEYS = ['http.route', 'url.path', 'http.target'] as const;
const DB_SYSTEM_KEYS = ['db.system.name', 'db.system'] as const;
const DB_TARGET_KEYS = ['db.namespace', 'db.name', 'server.address'] as const;
const MESSAGING_SYSTEM_KEYS = ['messaging.system'] as const;
const MESSAGING_TARGET_KEYS = [
  'messaging.destination.name',
  'messaging.destination',
] as const;

function firstDefined(
  attributes: Record<string, unknown>,
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    const value = attributes[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function hasAny(attributes: Record<string, unknown>, keys: readonly string[]): boolean {
  return firstDefined(attributes, keys) !== undefined;
}

/**
 * Read from the attributes and the span's kind, never invented: CLIENT/SERVER and PRODUCER/CONSUMER tell a request from
 * its answer and an emission from a reception. Without a known convention, `other`: kept for its instant.
 */
export function categorize(
  kind: SpanKind,
  attributes: Record<string, unknown>,
): IoCategory {
  if (hasAny(attributes, HTTP_METHOD_KEYS)) {
    return kind === SpanKind.SERVER ? 'http.in' : 'http.out';
  }
  if (hasAny(attributes, DB_SYSTEM_KEYS)) return 'db';
  if (hasAny(attributes, MESSAGING_SYSTEM_KEYS)) {
    return kind === SpanKind.CONSUMER ? 'messaging.consume' : 'messaging.publish';
  }
  return 'other';
}

function targetKeysFor(category: IoCategory): readonly string[] {
  switch (category) {
    case 'http.out':
      return HTTP_OUT_TARGET_KEYS;
    case 'http.in':
      return HTTP_IN_TARGET_KEYS;
    case 'db':
      return DB_TARGET_KEYS;
    case 'messaging.publish':
    case 'messaging.consume':
      return MESSAGING_TARGET_KEYS;
    default:
      return [];
  }
}

export function targetOf(
  category: IoCategory,
  attributes: Record<string, unknown>,
): string | undefined {
  const value = firstDefined(attributes, targetKeysFor(category));
  return typeof value === 'string' ? value : undefined;
}

/**
 * In BigInt, as a string: OTel's `hrTimeToNanoseconds` returns a number, and the current instant in nanoseconds (~1.7e18)
 * exceeds `Number.MAX_SAFE_INTEGER`, losing the low digits that order two close I/O.
 */
export function hrTimeToUnixNanoString(time: HrTime): string {
  const [seconds, nanos] = time;
  return (BigInt(seconds) * 1_000_000_000n + BigInt(nanos)).toString();
}

function statusOf(code: SpanStatusCode): SequenceSpanStatus {
  if (code === SpanStatusCode.OK) return 'ok';
  if (code === SpanStatusCode.ERROR) return 'error';
  return 'unset';
}

/** A trace is a file. */
function scalarAttributes(
  attributes: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      result[key] = value;
    }
  }
  return result;
}

export function toSequenceSpanRecord(fields: SpanFields): SequenceSpanRecord {
  const category = categorize(fields.kind, fields.attributes);
  const target = targetOf(category, fields.attributes);
  const record: SequenceSpanRecord = {
    traceId: fields.traceId,
    spanId: fields.spanId,
    name: fields.name,
    category,
    startUnixNano: hrTimeToUnixNanoString(fields.startTime),
    endUnixNano: hrTimeToUnixNanoString(fields.endTime),
    status: statusOf(fields.statusCode),
    attributes: scalarAttributes(fields.attributes),
  };
  if (fields.parentSpanId !== undefined) record.parentSpanId = fields.parentSpanId;
  if (fields.scopeName !== undefined) record.scope = fields.scopeName;
  if (target !== undefined) record.target = target;
  return record;
}

export function readSpan(span: ReadableSpan): SpanFields {
  const context = span.spanContext();
  const fields: SpanFields = {
    traceId: context.traceId,
    spanId: context.spanId,
    name: span.name,
    kind: span.kind,
    startTime: span.startTime,
    endTime: span.endTime,
    statusCode: span.status.code,
    attributes: span.attributes as Record<string, unknown>,
  };
  const parentSpanId = span.parentSpanContext?.spanId;
  if (parentSpanId !== undefined) fields.parentSpanId = parentSpanId;
  // `instrumentationScope` (recent) or `instrumentationLibrary` (older API).
  const scoped = span as {
    instrumentationScope?: { name?: string };
    instrumentationLibrary?: { name?: string };
  };
  const scopeName = scoped.instrumentationScope?.name ?? scoped.instrumentationLibrary?.name;
  if (scopeName !== undefined) fields.scopeName = scopeName;
  return fields;
}
