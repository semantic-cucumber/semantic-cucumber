/**
 * The order log's contract: what the SUT writes and the report reads. It is a package of its own because both the
 * producer (`@semantic-cucumber/otel`, in the SUT's process) and the reader (`@semantic-cucumber/cucumber`) depend on
 * it, type-only. Our own format rather than raw OTLP JSON: the report needs an ordered, categorized I/O timeline, not
 * OpenTelemetry's resources, scopes and links; versioned so traces already written stay readable.
 */

/** A trace is read with the version that wrote it. */
export const SEQUENCE_FORMAT = 2;

/**
 * Derived from OpenTelemetry semantic conventions at export, not guessed. `other` keeps a span no convention covers:
 * it still carries the order, without lying about its nature.
 */
export type IoCategory =
  | 'http.out'
  | 'http.in'
  | 'db'
  | 'messaging.publish'
  | 'messaging.consume'
  | 'other';

export type SequenceSpanStatus = 'unset' | 'ok' | 'error';

/**
 * Dated by the only faithful clock, the SUT process's: sort by `startUnixNano` for the true total order;
 * correlate to the scenario by `traceId` (injected by the calling test), never by an approximate time window.
 */
export interface SequenceSpanRecord {
  traceId: string;
  spanId: string;
  /** Absent at the root. */
  parentSpanId?: string;
  /** E.g. `GET`, `mysql.query`, `topic send`. */
  name: string;
  category: IoCategory;
  /** Nanoseconds since the epoch, as strings: beyond `Number.MAX_SAFE_INTEGER` a number would lose the precision that makes the order. */
  startUnixNano: string;
  endUnixNano: string;
  status: SequenceSpanStatus;
  /**
   * E.g. `@opentelemetry/instrumentation-http`. Two spans of the same call from different scopes betray a duplicate
   * instrumentation, which can then be removed without merging two real calls (same scope).
   */
  scope?: string;
  /** The URL, topic or table: the diagram's lifeline. */
  target?: string;
  /** Serializable only: a trace is a file. */
  attributes: Record<string, string | number | boolean>;
}

/** Each NDJSON line carries its version, so an old file stays readable after the format moves. */
export interface SequenceTraceLine {
  format: typeof SEQUENCE_FORMAT;
  span: SequenceSpanRecord;
}

/**
 * Whether a line is of a format this version reads. A service may still run the instrumentation of a former version,
 * which wrote its number, 1, under another name, and the same span.
 */
export function isReadableTraceLine(line: { readonly format?: unknown; readonly formatVersion?: unknown }): boolean {
  return line.format === SEQUENCE_FORMAT || line.formatVersion === 1;
}

/** Why the instrumentation wrote no span: another OpenTelemetry SDK already holds the process. */
export type SequenceNotStartedReason = 'sdk-already-started';

/** What a service said of its instrumentation when it started. */
export type SequenceStart = 'started' | SequenceNotStartedReason;

/**
 * The line a service writes when its instrumentation started. The trace is emptied before each run while the service
 * may already be up: without it, a restart that succeeded could not replace a start another SDK refused.
 */
export interface SequenceStartedLine {
  format: typeof SEQUENCE_FORMAT;
  started: true;
  /** Which process started, for a trace several processes write to. */
  pid: number;
}

/**
 * The line the instrumentation writes instead of spans when it could not start. Without it the report sees an empty
 * trace, and sends the reader to instrument a service that already is.
 */
export interface SequenceNotStartedLine {
  format: typeof SEQUENCE_FORMAT;
  notStarted: SequenceNotStartedReason;
  pid: number;
}

export function sequenceStartedLine(pid: number): string {
  const line: SequenceStartedLine = { format: SEQUENCE_FORMAT, started: true, pid };
  return `${JSON.stringify(line)}\n`;
}

export function sequenceNotStartedLine(reason: SequenceNotStartedReason, pid: number): string {
  const line: SequenceNotStartedLine = { format: SEQUENCE_FORMAT, notStarted: reason, pid };
  return `${JSON.stringify(line)}\n`;
}

export function sequenceStartOf(line: string): SequenceStart | undefined {
  if (!line.includes('"started"') && !line.includes('"notStarted"')) return undefined;
  try {
    const parsed = JSON.parse(line) as Partial<SequenceStartedLine & SequenceNotStartedLine>;
    if (!isReadableTraceLine(parsed)) return undefined;
    if (parsed.started === true) return 'started';
    return parsed.notStarted === 'sdk-already-started' ? parsed.notStarted : undefined;
  } catch {
    // A line cut short by the service's exit is no statement.
    return undefined;
  }
}

export function lastSequenceStartOf(lines: Iterable<string>): SequenceStart | undefined {
  let last: SequenceStart | undefined;
  for (const line of lines) last = sequenceStartOf(line) ?? last;
  return last;
}
