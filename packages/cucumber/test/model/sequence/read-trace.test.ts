import { describe, expect, it } from 'vitest';
import { readTrace } from '../../../src/model/sequence/read-trace';

function line(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    formatVersion: 1,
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
    const result = readTrace(`${line()}\n${line()}\n`);
    expect(result.spans).toHaveLength(2);
    expect(result.skipped).toBe(0);
  });

  it('ignores empty lines without counting them as rejected', () => {
    const result = readTrace(`\n${line()}\n\n`);
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(0);
  });

  it('tolerates a truncated last line, counting it as rejected', () => {
    const result = readTrace(`${line()}\n{"formatVersion":1,"span":{"traceId`);
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  it('ignores a line of an unknown format version', () => {
    const future = JSON.stringify({ formatVersion: 999, span: { traceId: 't' } });
    const result = readTrace(`${line()}\n${future}\n`);
    expect(result.spans).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  it('returns an empty result for empty content', () => {
    expect(readTrace('')).toEqual({ spans: [], skipped: 0 });
  });
});
