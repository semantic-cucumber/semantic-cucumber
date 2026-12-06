import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import {
  categorize,
  hrTimeToUnixNanoString,
  targetOf,
  toSequenceSpanRecord,
  type SpanFields,
} from '../src/mapping';

function baseFields(overrides: Partial<SpanFields> = {}): SpanFields {
  return {
    traceId: 'trace-1',
    spanId: 'span-1',
    name: 'op',
    kind: SpanKind.INTERNAL,
    startTime: [0, 0],
    endTime: [0, 0],
    statusCode: SpanStatusCode.UNSET,
    attributes: {},
    ...overrides,
  };
}

describe('categorize', () => {
  it('classifies an HTTP client as an outgoing call', () => {
    expect(categorize(SpanKind.CLIENT, { 'http.request.method': 'GET' })).toBe('http.out');
  });

  it('classifies an HTTP server as an incoming call', () => {
    expect(categorize(SpanKind.SERVER, { 'http.request.method': 'POST' })).toBe('http.in');
  });

  it('also recognizes the legacy HTTP key', () => {
    expect(categorize(SpanKind.CLIENT, { 'http.method': 'GET' })).toBe('http.out');
  });

  it('classifies a database access by the presence of the database system', () => {
    expect(categorize(SpanKind.CLIENT, { 'db.system': 'mysql' })).toBe('db');
  });

  it('classifies a producer as a message publish', () => {
    expect(categorize(SpanKind.PRODUCER, { 'messaging.system': 'kafka' })).toBe(
      'messaging.publish',
    );
  });

  it('classifies a consumer as a message consume', () => {
    expect(categorize(SpanKind.CONSUMER, { 'messaging.system': 'kafka' })).toBe(
      'messaging.consume',
    );
  });

  it('falls back to other when no convention applies', () => {
    expect(categorize(SpanKind.INTERNAL, { 'custom.attr': 'x' })).toBe('other');
  });
});

describe('targetOf', () => {
  it('takes the full URL for an HTTP call', () => {
    expect(targetOf('http.out', { 'url.full': 'https://api/x' })).toBe('https://api/x');
  });

  it('takes the received route for an incoming HTTP call, not the outgoing URL', () => {
    expect(targetOf('http.in', { 'http.route': '/orders/:id', 'url.path': '/orders/7' })).toBe(
      '/orders/:id',
    );
  });

  it('falls back to the path when the route of an incoming call is unknown', () => {
    expect(targetOf('http.in', { 'url.path': '/orders/7' })).toBe('/orders/7');
  });

  it('takes the database namespace for a database access', () => {
    expect(targetOf('db', { 'db.namespace': 'orders' })).toBe('orders');
  });

  it('takes the destination name for a message', () => {
    expect(targetOf('messaging.publish', { 'messaging.destination.name': 'events' })).toBe(
      'events',
    );
  });

  it('invents no target for other', () => {
    expect(targetOf('other', { 'url.full': 'https://api/x' })).toBeUndefined();
  });
});

describe('hrTimeToUnixNanoString', () => {
  it('adds seconds and nanoseconds as a string', () => {
    expect(hrTimeToUnixNanoString([2, 5])).toBe('2000000005');
  });

  it('keeps the low-order nanoseconds a number would lose', () => {
    // A realistic instant (~2023) exceeds Number.MAX_SAFE_INTEGER: a number would round the last digit, the one that
    // breaks ordering ties.
    expect(hrTimeToUnixNanoString([1_700_000_000, 123_456_789])).toBe('1700000000123456789');
  });
});

describe('toSequenceSpanRecord', () => {
  it('projects the essential fields of a span', () => {
    const record = toSequenceSpanRecord(
      baseFields({
        kind: SpanKind.CLIENT,
        startTime: [1, 0],
        endTime: [1, 500],
        statusCode: SpanStatusCode.OK,
        attributes: { 'http.request.method': 'GET', 'url.full': 'https://api/x' },
      }),
    );
    expect(record).toMatchObject({
      traceId: 'trace-1',
      spanId: 'span-1',
      category: 'http.out',
      target: 'https://api/x',
      status: 'ok',
      startUnixNano: '1000000000',
      endUnixNano: '1000000500',
    });
  });

  it('omits the parent when the span is a root', () => {
    const record = toSequenceSpanRecord(baseFields());
    expect(record).not.toHaveProperty('parentSpanId');
  });

  it('carries the parent when there is one', () => {
    const record = toSequenceSpanRecord(baseFields({ parentSpanId: 'span-0' }));
    expect(record.parentSpanId).toBe('span-0');
  });

  it('omits the target for an uncategorized span', () => {
    const record = toSequenceSpanRecord(baseFields());
    expect(record).not.toHaveProperty('target');
  });

  // The emitting scope tells an instrumentation duplicate from a genuinely repeated call.
  it('carries the instrumentation scope when known', () => {
    const record = toSequenceSpanRecord(baseFields({ scopeName: '@opentelemetry/instrumentation-http' }));
    expect(record.scope).toBe('@opentelemetry/instrumentation-http');
  });

  it('omits the scope when the instrumentation does not provide it', () => {
    const record = toSequenceSpanRecord(baseFields());
    expect(record).not.toHaveProperty('scope');
  });

  it('keeps only scalar attributes, since a trace is a file', () => {
    const record = toSequenceSpanRecord(
      baseFields({
        attributes: {
          'http.request.method': 'GET',
          count: 3,
          enabled: true,
          'http.request.header.accept': ['a', 'b'],
          nested: { x: 1 },
        },
      }),
    );
    expect(record.attributes).toEqual({
      'http.request.method': 'GET',
      count: 3,
      enabled: true,
    });
  });

  it('translates an error status', () => {
    const record = toSequenceSpanRecord(baseFields({ statusCode: SpanStatusCode.ERROR }));
    expect(record.status).toBe('error');
  });
});
