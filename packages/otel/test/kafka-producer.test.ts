import { EventEmitter } from 'node:events';
import { context, SpanKind, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type ReadableSpan,
} from '@opentelemetry/sdk-trace-base';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { wrapDataEmit } from '../src/kafka-consumer';
import { withTraceContext } from '../src/kafka-headers';
import { wrapProduce } from '../src/kafka-producer';

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const getTracer = () => provider.getTracer('test');

type Produce = (...args: unknown[]) => unknown;

/** Records what the underlying client really received. */
function instrumentedProduce(): { produce: Produce; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const original: Produce = (...args) => {
    calls.push(args);
    return true;
  };
  return { produce: wrapProduce(getTracer)(original) as Produce, calls };
}

function headerValue(headers: unknown, key: string): unknown {
  return (headers as Array<Record<string, unknown>>).find((header) => key in header)?.[key];
}

function finishedSpan(name: string): ReadableSpan {
  const span = exporter.getFinishedSpans().find((candidate) => candidate.name === name);
  expect(span).toBeDefined();
  return span as ReadableSpan;
}

const envelope = Buffer.from(JSON.stringify({ type: 'ShipmentCreated', payload: {} }));

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
});

afterAll(() => {
  context.disable();
});

beforeEach(() => {
  exporter.reset();
});

describe('Kafka producer instrumentation', () => {
  it('opens a publish span named after the event type', () => {
    instrumentedProduce().produce('shipments', null, envelope, null, 0);

    const span = finishedSpan('ShipmentCreated');
    expect(span.kind).toBe(SpanKind.PRODUCER);
    expect(span.attributes['messaging.destination.name']).toBe('shipments');
  });

  it('sets the publish span traceparent as a message header', () => {
    const { produce, calls } = instrumentedProduce();

    produce('shipments', null, envelope, null, 0);

    const span = finishedSpan('ShipmentCreated');
    const { traceId, spanId } = span.spanContext();
    expect(calls[0]).toHaveLength(7);
    expect(String(headerValue(calls[0]?.[6], 'traceparent'))).toBe(`00-${traceId}-${spanId}-01`);
  });

  it('keeps the SUT headers and the preceding arguments', () => {
    const { produce, calls } = instrumentedProduce();
    const headers = [{ correlation: 'c-1' }];

    produce('shipments', 2, envelope, 'key', 42, 'opaque', headers);

    expect(calls[0]?.slice(0, 6)).toEqual(['shipments', 2, envelope, 'key', 42, 'opaque']);
    expect(headerValue(calls[0]?.[6], 'correlation')).toBe('c-1');
    expect(headerValue(calls[0]?.[6], 'traceparent')).toBeDefined();
    expect(headers).toEqual([{ correlation: 'c-1' }]);
  });

  it('lets the traceparent set by the SUT itself win', () => {
    const { produce, calls } = instrumentedProduce();
    const headers = [{ traceparent: 'posé-par-le-sut' }];

    produce('shipments', null, envelope, null, 0, undefined, headers);

    expect(calls[0]?.[6]).toBe(headers);
  });

  it('marks the span as failed and rethrows when the client throws', () => {
    const produce = wrapProduce(getTracer)(() => {
      throw new Error('not connected');
    }) as Produce;

    expect(() => produce('shipments', null, envelope)).toThrow('not connected');
    expect(finishedSpan('ShipmentCreated').status.message).toBe('not connected');
  });
});

describe('producer to consumer propagation', () => {
  it('attaches the consumption to the publish span, in the same trace', () => {
    const { produce, calls } = instrumentedProduce();
    const consumer = new EventEmitter();
    consumer.emit = wrapDataEmit(getTracer)(consumer.emit.bind(consumer)) as typeof consumer.emit;

    produce('shipments', null, envelope, null, 0);
    consumer.emit('data', { topic: 'shipments', value: envelope, headers: calls[0]?.[6] });

    const [published, consumed] = exporter.getFinishedSpans();
    expect(consumed?.spanContext().traceId).toBe(published?.spanContext().traceId);
    expect(consumed?.parentSpanContext?.spanId).toBe(published?.spanContext().spanId);
  });
});

describe('adding the trace context to headers', () => {
  it('leaves headers of an unknown shape alone', () => {
    const headers = { traceparent: 'x' };
    const span = getTracer().startSpan('s');

    expect(withTraceContext(trace.setSpan(context.active(), span), headers)).toBe(headers);
  });

  it('leaves headers untouched outside any span', () => {
    expect(withTraceContext(context.active(), undefined)).toBeUndefined();
  });
});
