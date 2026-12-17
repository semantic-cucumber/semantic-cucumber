import { appendFileSync } from 'node:fs';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ProxyTracerProvider, trace } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { sequenceNotStartedLine, sequenceStartedLine } from '@semantic-cucumber/sequence-format';
import { FileExporter } from './file-exporter';
import { KafkaConsumerInstrumentation } from './kafka-consumer';
import { KafkaProducerInstrumentation } from './kafka-producer';
import { MysqlParametersInstrumentation } from './mysql-parameters';
import { startSequenceTelemetry, TRACE_FILE_ENV } from './telemetry';

/**
 * `node --import @semantic-cucumber/otel/register main.js`. Only side effects: the SDK mounts before the SUT's code runs,
 * so the auto-instrumentations patch `http`, `mysql2`, `kafkajs`… in time.
 */

/**
 * At most one SDK per process: this module may be evaluated twice (ESM via `--import` and CJS via a `require`, or again
 * through the IITM loader), and two SDKs instrument each call twice — `diagnostics_channel` instrumentations (undici,
 * mysql2…) subscribe again on each mount. The flag lives on `globalThis` under `Symbol.for`, shared across ESM and CJS.
 */
const MOUNTED = Symbol.for('@semantic-cucumber/otel.mounted');
const globalHost = globalThis as Record<symbol, unknown>;

if (!globalHost[MOUNTED]) {
  globalHost[MOUNTED] = true;

  // The auto-instrumentation creates `import-in-the-middle` hooks but does not install the ESM loader that fires them:
  // without it, an ESM SUT is never patched. Registered before the SDK and the SUT's module graph (`--import`); inert
  // under `--require`. The base URL resolves the bare specifier: bundled as CJS, `import.meta.url` becomes `undefined`
  // and Node falls back to a `data:` base where it cannot resolve, silently (asynchronous failure).
  const selfUrl =
    typeof __filename === 'string' ? pathToFileURL(__filename).href : import.meta.url;
  register('import-in-the-middle/hook.mjs', selfUrl);

  /**
   * Traces only: by default NodeSDK also pushes metrics and logs to an OTLP collector (localhost:4318) that does not exist
   * in tests. Both channels and the default trace exporter are turned off, without overriding an explicit choice of the SUT.
   */
  process.env.OTEL_METRICS_EXPORTER ??= 'none';
  process.env.OTEL_LOGS_EXPORTER ??= 'none';
  process.env.OTEL_TRACES_EXPORTER ??= 'none';

  startSequenceTelemetry({
    createSdk: (traceFilePath) =>
      new NodeSDK({
        spanProcessors: [new SimpleSpanProcessor(new FileExporter(traceFilePath))],
        // mysql2 is owned (bound values, see mysql-parameters), the standard one turned off. The Confluent Kafka producer and
        // consumer, which OTel does not cover, stay inert when the module is absent.
        instrumentations: [
          new MysqlParametersInstrumentation(),
          new KafkaProducerInstrumentation(),
          new KafkaConsumerInstrumentation(),
          getNodeAutoInstrumentations({
            '@opentelemetry/instrumentation-mysql2': { enabled: false },
          }),
        ],
      }),
    // Until a provider registers, the global one delegates to the API's no-op provider, the one a fresh proxy holds.
    isTracingTaken: () => {
      const provider = trace.getTracerProvider();
      return !(provider instanceof ProxyTracerProvider) || provider.getDelegate() !== new ProxyTracerProvider().getDelegate();
    },
    onTracingTaken: (traceFilePath) => {
      console.warn(
        '[semantic-cucumber/otel] An OpenTelemetry SDK is already started in this process, and OpenTelemetry takes one per process: no sequence trace will be written. See the README of @semantic-cucumber/otel.',
      );
      appendFileSync(traceFilePath, sequenceNotStartedLine('sdk-already-started', process.pid));
    },
    onStarted: (traceFilePath) => appendFileSync(traceFilePath, sequenceStartedLine(process.pid)),
    onMissingTraceFile: () => {
      // No target file: mount nothing and say so, rather than run empty.
      console.warn(
        `[semantic-cucumber/otel] ${TRACE_FILE_ENV} is not set: no sequence trace will be written.`,
      );
    },
  });
}
