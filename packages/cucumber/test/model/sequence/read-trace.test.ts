import { describe, expect, it } from 'vitest';
import { sequenceStartedLine } from '@semantic-cucumber/sequence-format';
import { readTrace } from '../../../src/model/sequence/read-trace';

function linesOf(ndjson: string): string[] {
  return ndjson.split('\n');
}

function line(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 2,
    span: {
      traceId: 't1',
      spanId: 's1',
      name: 'GET',
      category: 'http.out',
      startUnixNano: '1',
      endUnixNano: '2',
      status: 'ok',
      attributes: {},
      ...overrides,
    },
  });
}

describe('readTrace', () => {
  it('keeps the spans of valid lines', () => {
    const result = readTrace(linesOf(`${line()}\n${line()}\n`));
    expect(result.spans).toHaveLength(2);
    expect(result.skipped).toBe(0);
  });

  it('ignores empty lines without counting them as rejected', () => {
    const result = readTrace(linesOf(`\n${line()}\n\n`));
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(0);
  });

  it('tolerates a truncated last line, counting it as rejected', () => {
    const result = readTrace(linesOf(`${line()}\n{"format":2,"span":{"traceId`));
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  // The service may keep the instrumentation of a former version, in a repository of its own.
  it('reads the lines a former instrumentation writes', () => {
    const { format: _format, ...former } = JSON.parse(line()) as Record<string, unknown>;

    expect(readTrace(linesOf(JSON.stringify({ formatVersion: 1, ...former }))).spans).toHaveLength(1);
  });

  it('ignores a line of an unknown format version', () => {
    const future = JSON.stringify({ format: 999, span: { traceId: 't' } });
    const result = readTrace(linesOf(`${line()}\n${future}\n`));
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  it('returns an empty result for empty content', () => {
    expect(readTrace(linesOf(''))).toEqual({ spans: [], skipped: 0 });
  });

  it('skips the start of the service without counting it as rejected', () => {
    const result = readTrace(linesOf(`${sequenceStartedLine(2)}${line()}\n`));
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(0);
  });
});
