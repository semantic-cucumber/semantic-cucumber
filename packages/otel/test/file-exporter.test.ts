import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { ExportResultCode } from '@opentelemetry/core';
import type { ReadableSpan } from '@opentelemetry/sdk-trace-base';
import type { SequenceTraceLine } from '@semantic-cucumber/sequence-format';
import { describe, expect, it } from 'vitest';
import { FileExporter } from '../src/file-exporter';

function fakeSpan(overrides: Partial<ReadableSpan> = {}): ReadableSpan {
  return {
    name: 'GET',
    kind: SpanKind.CLIENT,
    spanContext: () => ({ traceId: 'trace-1', spanId: 'span-1', traceFlags: 1 }),
    startTime: [1, 0],
    endTime: [1, 500],
    status: { code: SpanStatusCode.OK },
    attributes: { 'http.request.method': 'GET', 'url.full': 'https://api/x' },
    ...overrides,
  } as unknown as ReadableSpan;
}

function exportSpans(spans: ReadableSpan[]): { file: string; code: ExportResultCode } {
  const file = join(mkdtempSync(join(tmpdir(), 'seq-trace-')), 'trace.ndjson');
  const exporter = new FileExporter(file);
  let code: ExportResultCode | undefined;
  exporter.export(spans, (result) => {
    code = result.code;
  });
  return { file, code: code as ExportResultCode };
}

function readLines(file: string): SequenceTraceLine[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as SequenceTraceLine);
}

describe('FileExporter', () => {
  it('writes one versioned NDJSON line per span', () => {
    const { file, code } = exportSpans([fakeSpan(), fakeSpan()]);

    expect(code).toBe(ExportResultCode.SUCCESS);
    const lines = readLines(file);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.formatVersion).toBe(1);
    expect(lines[0]?.span.category).toBe('http.out');
    expect(lines[0]?.span.target).toBe('https://api/x');
  });

  it('appends to the file without overwriting earlier exports', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'seq-trace-')), 'trace.ndjson');
    const exporter = new FileExporter(file);
    exporter.export([fakeSpan()], () => {});
    exporter.export([fakeSpan()], () => {});

    expect(readLines(file)).toHaveLength(2);
  });

  it('reports a failure when the path is not writable', () => {
    const exporter = new FileExporter('/chemin/inexistant/trace.ndjson');
    let code: ExportResultCode | undefined;
    exporter.export([fakeSpan()], (result) => {
      code = result.code;
    });
    expect(code).toBe(ExportResultCode.FAILED);
  });
});
