import { SEQUENCE_FORMAT_VERSION, sequenceStartOf, type SequenceSpanRecord } from '@semantic-cucumber/sequence-format';

/**
 * Reads the NDJSON the `@semantic-cucumber/otel` producer writes. A line of another format version is skipped,
 * never misread. The file is append-only, so a last line cut by an abrupt SUT exit is skipped rather than failing the
 * whole read; the skipped count is returned so a real problem is not hidden.
 */

export interface TraceReadResult {
  spans: SequenceSpanRecord[];
  /** Lines neither a span nor a start of the service: invalid JSON, or of an unknown version. */
  skipped: number;
}

export function readTrace(lines: Iterable<string>): TraceReadResult {
  const spans: SequenceSpanRecord[] = [];
  let skipped = 0;

  for (const line of lines) {
    if (line.trim().length === 0 || sequenceStartOf(line) !== undefined) continue;

    const span = parseLine(line);
    if (span === undefined) {
      skipped += 1;
      continue;
    }
    spans.push(span);
  }

  return { spans, skipped };
}

function parseLine(line: string): SequenceSpanRecord | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return undefined;
  }

  if (!isRecord(parsed)) return undefined;
  if (parsed.formatVersion !== SEQUENCE_FORMAT_VERSION) return undefined;
  if (!isRecord(parsed.span)) return undefined;

  return parsed.span as unknown as SequenceSpanRecord;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
