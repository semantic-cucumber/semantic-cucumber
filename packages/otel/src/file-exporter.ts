import { appendFileSync } from 'node:fs';
import type { ExportResult } from '@opentelemetry/core';
import { ExportResultCode } from '@opentelemetry/core';
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace-base';
import { SEQUENCE_FORMAT_VERSION, type SequenceTraceLine } from '@semantic-cucumber/sequence-format';
import { readSpan, toSequenceSpanRecord } from './mapping';

/**
 * Append-only NDJSON rather than one JSON document: a brutal exit leaves a truncated file readable line by line, never a
 * JSON broken mid-array. Synchronous on purpose: in tests, the line being on disk matters more than speed.
 */
export class FileExporter implements SpanExporter {
  constructor(private readonly filePath: string) {}

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    try {
      const payload = spans.map((span) => this.lineFor(span)).join('');
      if (payload.length > 0) appendFileSync(this.filePath, payload);
      resultCallback({ code: ExportResultCode.SUCCESS });
    } catch (error) {
      resultCallback({
        code: ExportResultCode.FAILED,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }

  async shutdown(): Promise<void> {
    // Each export already wrote and flushed synchronously.
  }

  async forceFlush(): Promise<void> {
  }

  private lineFor(span: ReadableSpan): string {
    const line: SequenceTraceLine = {
      formatVersion: SEQUENCE_FORMAT_VERSION,
      span: toSequenceSpanRecord(readSpan(span)),
    };
    return `${JSON.stringify(line)}\n`;
  }
}
