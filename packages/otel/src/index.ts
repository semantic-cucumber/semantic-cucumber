/** The advanced surface, to compose one's own SDK; the happy path is `@semantic-cucumber/otel/register`. */
export { FileExporter } from './file-exporter';
export {
  categorize,
  hrTimeToUnixNanoString,
  readSpan,
  targetOf,
  toSequenceSpanRecord,
  type SpanFields,
} from './mapping';
export {
  startSequenceTelemetry,
  TRACE_FILE_ENV,
  type SequenceSdk,
  type StartSequenceTelemetryOptions,
} from './telemetry';

// The trace format belongs to `sequence-format`, re-exported for whoever writes a reader.
export {
  SEQUENCE_FORMAT_VERSION,
  type IoCategory,
  type SequenceSpanRecord,
  type SequenceSpanStatus,
  type SequenceTraceLine,
} from '@semantic-cucumber/sequence-format';
