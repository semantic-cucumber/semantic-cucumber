import { context, SpanKind, SpanStatusCode, trace, type Span, type Tracer } from '@opentelemetry/api';
import {
  InstrumentationBase,
  InstrumentationNodeModuleDefinition,
  InstrumentationNodeModuleFile,
  isWrapped,
} from '@opentelemetry/instrumentation';
import { withTraceContext } from './kafka-headers';
import { decodeMessage } from './kafka-message';

/**
 * OTel instruments only `kafkajs`, not the Confluent client: without a produce span an emitted event has no position in
 * the trace. Registered unconditionally next to the auto-instrumentations: the module's presence in the project decides
 * which one fires, never a corpus setting. The span opens in the active context — `produce()` runs synchronously in the
 * handler — so it nests under the `http.in` server span, at the real emission.
 */

const CONFLUENT_KAFKA = '@confluentinc/kafka-javascript';
const VERSIONS = ['>=1 <2'];

/** `produce(topic, partition, message, key, timestamp, opaque, headers)`. */
const HEADERS_ARGUMENT_INDEX = 6;

function startPublishSpan(tracer: Tracer, topicArgument: unknown, message: unknown): Span {
  const topic = typeof topicArgument === 'string' ? topicArgument : undefined;
  const decoded = decodeMessage(message);
  const attributes: Record<string, string> = {
    'messaging.system': 'kafka',
    'messaging.operation.name': 'publish',
  };
  if (topic !== undefined) attributes['messaging.destination.name'] = topic;
  if (decoded.body !== undefined) attributes['messaging.message.body'] = decoded.body;
  const name = decoded.type ?? (topic !== undefined ? `publish ${topic}` : 'publish');
  return tracer.startSpan(name, { kind: SpanKind.PRODUCER, attributes }, context.active());
}

/**
 * The consumer (another service, or the SUT itself) continues the trace only if the message
 * carries it: the publish span's context is injected as a `traceparent` header.
 */
function argumentsWithTraceContext(args: unknown[], span: Span): unknown[] {
  const carried = [...args];
  while (carried.length <= HEADERS_ARGUMENT_INDEX) carried.push(undefined);
  carried[HEADERS_ARGUMENT_INDEX] = withTraceContext(
    trace.setSpan(context.active(), span),
    args[HEADERS_ARGUMENT_INDEX],
  );
  return carried;
}

/**
 * `produce` is synchronous and fire-and-forget (the real send happens on `poll()`): the span
 * stands for the ENQUEUE, the moment the SUT decides to emit. Our own failures never break the
 * SUT's emission.
 */
export function wrapProduce(getTracer: () => Tracer) {
  return (originalRaw: unknown) => {
    const original = originalRaw as (...args: unknown[]) => unknown;
    return function instrumentedProduce(this: unknown, ...args: unknown[]): unknown {
      let span: Span;
      let carried: unknown[];
      try {
        span = startPublishSpan(getTracer(), args[0], args[2]);
        carried = argumentsWithTraceContext(args, span);
      } catch {
        return original.apply(this, args);
      }

      try {
        const result = original.apply(this, carried);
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

export class KafkaProducerInstrumentation extends InstrumentationBase {
  constructor() {
    super('@semantic-cucumber/otel/kafka-producer', '0.0.0', {});
  }

  protected init(): InstrumentationNodeModuleDefinition[] {
    const patch = (prototype: Record<string, unknown>): void => {
      if (typeof prototype.produce !== 'function') return;
      if (isWrapped(prototype.produce)) this._unwrap(prototype, 'produce');
      this._wrap(prototype, 'produce', wrapProduce(() => this.tracer));
    };
    const unpatch = (prototype: Record<string, unknown>): void => {
      if (isWrapped(prototype.produce)) this._unwrap(prototype, 'produce');
    };
    return [
      new InstrumentationNodeModuleDefinition(CONFLUENT_KAFKA, VERSIONS, undefined, undefined, [
        // `lib/producer.js` does `module.exports = Producer`: the export IS the class. The
        // HighLevelProducer delegates to this same prototype method, so one seam covers both.
        new InstrumentationNodeModuleFile(
          `${CONFLUENT_KAFKA}/lib/producer.js`,
          VERSIONS,
          (moduleExports) => {
            const producer = moduleExports as { prototype?: Record<string, unknown> };
            if (producer.prototype) patch(producer.prototype);
            return moduleExports;
          },
          (moduleExports) => {
            if (moduleExports === undefined) return;
            const producer = moduleExports as { prototype?: Record<string, unknown> };
            if (producer.prototype) unpatch(producer.prototype);
          },
        ),
      ]),
    ];
  }
}
