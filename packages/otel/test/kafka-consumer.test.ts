import { EventEmitter } from 'node:events';
import { context, ROOT_CONTEXT, SpanKind, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type ReadableSpan,
} from '@opentelemetry/sdk-trace-base';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { wrapDataEmit } from '../src/kafka-consumer';
import { extractTraceContext } from '../src/kafka-headers';
import { decodeMessage } from '../src/kafka-message';

const SCENARIO_TRACE_ID = '0af7651916cd43dd8448eb211c80319c';
const SCENARIO_SPAN_ID = 'b7ad6b7169203331';
const TRACEPARENT = `00-${SCENARIO_TRACE_ID}-${SCENARIO_SPAN_ID}-01`;

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
const contextManager = new AsyncLocalStorageContextManager();

class FakeConsumer extends EventEmitter {}

function instrumentedConsumer(): FakeConsumer {
  const consumer = new FakeConsumer();
  const originalEmit = consumer.emit.bind(consumer);
  consumer.emit = wrapDataEmit(() => provider.getTracer('test'))(originalEmit) as typeof consumer.emit;
  return consumer;
}

function onlyFinishedSpan(): ReadableSpan {
  const spans = exporter.getFinishedSpans();
  expect(spans).toHaveLength(1);
  return spans[0] as ReadableSpan;
}

function message(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    topic: 'shipments',
    value: Buffer.from(JSON.stringify({ type: 'ShipmentCreated', payload: { id: 1 } })),
    headers: [{ traceparent: Buffer.from(TRACEPARENT) }],
    ...overrides,
  };
}

beforeAll(() => {
  context.setGlobalContextManager(contextManager.enable());
});

afterAll(() => {
  context.disable();
});

beforeEach(() => {
  exporter.reset();
});

describe('Kafka consumer instrumentation', () => {
  it('attaches the consumption to the scenario trace carried by the traceparent header', () => {
    instrumentedConsumer().emit('data', message());

    const span = onlyFinishedSpan();
    expect(span.spanContext().traceId).toBe(SCENARIO_TRACE_ID);
    expect(span.parentSpanContext?.spanId).toBe(SCENARIO_SPAN_ID);
    expect(span.kind).toBe(SpanKind.CONSUMER);
  });

  it('names the span after the event type and describes its topic and body', () => {
    instrumentedConsumer().emit('data', message());

    const span = onlyFinishedSpan();
    expect(span.name).toBe('ShipmentCreated');
    expect(span.attributes).toMatchObject({
      'messaging.system': 'kafka',
      'messaging.operation.name': 'receive',
      'messaging.destination.name': 'shipments',
      'messaging.message.body': JSON.stringify({ type: 'ShipmentCreated', payload: { id: 1 } }),
    });
  });

  it('runs the handler in the span context so that its calls nest under it', () => {
    const consumer = instrumentedConsumer();
    let activeSpanId: string | undefined;
    consumer.on('data', () => {
      activeSpanId = trace.getActiveSpan()?.spanContext().spanId;
    });

    consumer.emit('data', message());

    expect(activeSpanId).toBe(onlyFinishedSpan().spanContext().spanId);
  });

  it('keeps the span context in the asynchronous continuation of the handler', async () => {
    const consumer = instrumentedConsumer();
    let pending: Promise<string | undefined> = Promise.resolve(undefined);
    consumer.on('data', () => {
      pending = (async () => {
        await Promise.resolve();
        return trace.getActiveSpan()?.spanContext().traceId;
      })();
    });

    consumer.emit('data', message());

    expect(await pending).toBe(SCENARIO_TRACE_ID);
  });

  it('opens its own trace when the message carries no traceparent', () => {
    instrumentedConsumer().emit('data', message({ headers: undefined }));

    const span = onlyFinishedSpan();
    expect(span.spanContext().traceId).not.toBe(SCENARIO_TRACE_ID);
    expect(span.parentSpanContext).toBeUndefined();
  });

  it('falls back to the topic when the body does not follow the envelope', () => {
    instrumentedConsumer().emit('data', message({ value: Buffer.from('plain text') }));

    expect(onlyFinishedSpan().name).toBe('receive shipments');
  });

  it('ignores tombstones and the other client events', () => {
    const consumer = instrumentedConsumer();
    let received = 0;
    consumer.on('data', () => received++);
    consumer.on('ready', () => received++);

    consumer.emit('data', message({ value: null }));
    consumer.emit('ready', {});

    expect(received).toBe(2);
    expect(exporter.getFinishedSpans()).toHaveLength(0);
  });

  it('marks the span as failed and rethrows when the handler throws', () => {
    const consumer = instrumentedConsumer();
    consumer.on('data', () => {
      throw new Error('handler failed');
    });

    expect(() => consumer.emit('data', message())).toThrow('handler failed');
    expect(onlyFinishedSpan().status.message).toBe('handler failed');
  });
});

describe('trace context extraction from Kafka headers', () => {
  it('reads a traceparent passed as a string', () => {
    const extracted = extractTraceContext(ROOT_CONTEXT, [{ other: 'x' }, { traceparent: TRACEPARENT }]);

    expect(trace.getSpanContext(extracted)).toMatchObject({
      traceId: SCENARIO_TRACE_ID,
      spanId: SCENARIO_SPAN_ID,
      isRemote: true,
    });
  });

  it('leaves the context untouched when the traceparent is malformed', () => {
    const extracted = extractTraceContext(ROOT_CONTEXT, [{ traceparent: 'not-a-traceparent' }]);

    expect(extracted).toBe(ROOT_CONTEXT);
  });

  it('leaves the context untouched when the headers are not a list', () => {
    expect(extractTraceContext(ROOT_CONTEXT, { traceparent: TRACEPARENT })).toBe(ROOT_CONTEXT);
  });
});

describe('Kafka message decoding', () => {
  it('caps a body that is too long', () => {
    const decoded = decodeMessage('x'.repeat(5000));

    expect(decoded.body).toHaveLength(4097);
  });

  it('decodes nothing from a message that is neither a Buffer nor a string', () => {
    expect(decodeMessage(42)).toEqual({});
  });
});
