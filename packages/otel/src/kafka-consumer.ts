import {
  context,
  SpanKind,
  SpanStatusCode,
  trace,
  type Context,
  type Span,
  type Tracer,
} from '@opentelemetry/api';
import {
  InstrumentationBase,
  InstrumentationNodeModuleDefinition,
  InstrumentationNodeModuleFile,
  isWrapped,
} from '@opentelemetry/instrumentation';
import { extractTraceContext } from './kafka-headers';
import { decodeMessage } from './kafka-message';

/**
 * Consumer counterpart of `KafkaProducerInstrumentation` (OTel only covers kafkajs).
 *
 * The span's parent comes from the message's `traceparent` header: without it the span would
 * open a fresh trace that matches no scenario, and the report drops unmatched diagrams.
 */

const CONFLUENT_KAFKA = '@confluentinc/kafka-javascript';
const VERSIONS = ['>=1 <2'];

interface ConsumedMessage {
  readonly topic?: unknown;
  readonly value?: unknown;
  readonly headers?: unknown;
}

function startConsumeSpan(
  tracer: Tracer,
  message: ConsumedMessage,
): { span: Span; parent: Context } {
  const topic = typeof message.topic === 'string' ? message.topic : undefined;
  const decoded = decodeMessage(message.value);
  const attributes: Record<string, string> = {
    'messaging.system': 'kafka',
    'messaging.operation.name': 'receive',
  };
  if (topic !== undefined) attributes['messaging.destination.name'] = topic;
  if (decoded.body !== undefined) attributes['messaging.message.body'] = decoded.body;
  const name = decoded.type ?? (topic !== undefined ? `receive ${topic}` : 'receive');
  const parent = extractTraceContext(context.active(), message.headers);
  const span = tracer.startSpan(name, { kind: SpanKind.CONSUMER, attributes }, parent);
  return { span, parent };
}

function isConsumableMessage(message: unknown): message is ConsumedMessage {
  // Tombstones (no value) carry no event to show.
  return (
    message !== null &&
    typeof message === 'object' &&
    (message as ConsumedMessage).value !== undefined &&
    (message as ConsumedMessage).value !== null
  );
}

/**
 * Wraps `emit` rather than `on`: every subscription style (on/once/addListener/streams) is
 * reached through the single `emit('data', message)` of flowing mode.
 *
 * Listeners run inside the span's context so the handler's http/db calls nest under it. The
 * handler is fire-and-forget, so the span ends after the synchronous part: nesting comes from
 * `parentSpanId`, not from duration. Our own failures never break the SUT's consumption.
 */
export function wrapDataEmit(getTracer: () => Tracer) {
  return (originalRaw: unknown) => {
    const original = originalRaw as (...args: unknown[]) => unknown;
    return function instrumentedEmit(this: unknown, event: unknown, ...rest: unknown[]): unknown {
      if (event !== 'data' || !isConsumableMessage(rest[0])) return original.call(this, event, ...rest);

      let span: Span;
      let parent: Context;
      try {
        ({ span, parent } = startConsumeSpan(getTracer(), rest[0]));
      } catch {
        return original.call(this, event, ...rest);
      }

      try {
        const result = context.with(trace.setSpan(parent, span), () => original.call(this, event, ...rest));
        span.end();
        return result;
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: (error as Error)?.message });
        span.end();
        throw error;
      }
    };
  };
}

export class KafkaConsumerInstrumentation extends InstrumentationBase {
  constructor() {
    super('@semantic-cucumber/otel/kafka-consumer', '0.0.0', {});
  }

  protected init(): InstrumentationNodeModuleDefinition[] {
    const patch = (prototype: Record<string, unknown>): void => {
      if (typeof prototype.emit !== 'function') return;
      if (isWrapped(prototype.emit)) this._unwrap(prototype, 'emit');
      this._wrap(prototype, 'emit', wrapDataEmit(() => this.tracer));
    };
    const unpatch = (prototype: Record<string, unknown>): void => {
      if (isWrapped(prototype.emit)) this._unwrap(prototype, 'emit');
    };
    return [
      new InstrumentationNodeModuleDefinition(CONFLUENT_KAFKA, VERSIONS, undefined, undefined, [
        // `lib/kafka-consumer.js` does `module.exports = KafkaConsumer`: the export IS the class.
        new InstrumentationNodeModuleFile(
          `${CONFLUENT_KAFKA}/lib/kafka-consumer.js`,
          VERSIONS,
          (moduleExports) => {
            const consumer = moduleExports as { prototype?: Record<string, unknown> };
            if (consumer.prototype) patch(consumer.prototype);
            return moduleExports;
          },
          (moduleExports) => {
            if (moduleExports === undefined) return;
            const consumer = moduleExports as { prototype?: Record<string, unknown> };
            if (consumer.prototype) unpatch(consumer.prototype);
          },
        ),
      ]),
    ];
  }
}
