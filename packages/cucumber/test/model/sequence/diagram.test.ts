import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SequenceSpanRecord } from '@semantic-cucumber/sequence-format';
import { describe, expect, it } from 'vitest';
import { buildSequenceDiagrams, isWorthShowing } from '../../../src/model/sequence/diagram';
import { readTrace } from '../../../src/model/sequence/read-trace';

function span(overrides: Partial<SequenceSpanRecord> = {}): SequenceSpanRecord {
  return {
    traceId: 't1',
    spanId: 's',
    name: 'op',
    category: 'other',
    startUnixNano: '0',
    endUnixNano: '0',
    status: 'unset',
    attributes: {},
    ...overrides,
  };
}

describe('buildSequenceDiagrams', () => {
  it('keeps the values bound to a statement, unless the statement names a secret among its columns', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'a', category: 'db', name: 'INSERT', startUnixNano: '1', attributes: { 'db.query.text': 'INSERT INTO orders (id, status) VALUES (?, ?)', 'db.query.parameters': '["o-1","placed"]' } }),
      span({ spanId: 'b', category: 'db', name: 'INSERT', startUnixNano: '2', attributes: { 'db.query.text': 'INSERT INTO customers (email, password_hash) VALUES (?, ?)', 'db.query.parameters': '["alice@demo-shop.test","h-1"]' } }),
    ]);

    expect(diagram?.steps.map((step) => step.attributes['db.query.parameters'])).toEqual(['["o-1","placed"]', '<redacted>']);
  });

  it('drops internal noise (other) from the exchanges shown', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'a', category: 'http.in', startUnixNano: '1' }),
      span({ spanId: 'noise', category: 'other', startUnixNano: '2' }),
      span({ spanId: 'b', category: 'db', name: 'SELECT shop.orders', startUnixNano: '3' }),
    ]);
    expect(diagram?.steps.map((s) => s.spanId)).toEqual(['a', 'b']);
  });

  it('drops database plumbing (SET, START TRANSACTION) and keeps only data queries', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'in', category: 'http.in', startUnixNano: '1' }),
      span({ spanId: 'set', category: 'db', name: 'SET', startUnixNano: '2' }),
      span({ spanId: 'begin', category: 'db', name: 'START TRANSACTION', startUnixNano: '3' }),
      span({ spanId: 'read', category: 'db', name: 'SELECT shop.orders', startUnixNano: '4' }),
      span({ spanId: 'commit', category: 'db', name: 'COMMIT', startUnixNano: '5' }),
    ]);
    expect(diagram?.steps.map((s) => s.spanId)).toEqual(['in', 'read']);
  });

  it('recognizes a data query by the OTel operation attribute, not only by the name', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'in', category: 'http.in', startUnixNano: '1' }),
      span({
        spanId: 'write',
        category: 'db',
        name: 'shop.incident',
        attributes: { 'db.operation.name': 'INSERT' },
        startUnixNano: '2',
      }),
    ]);
    expect(diagram?.steps.map((s) => s.spanId)).toEqual(['in', 'write']);
  });

  it('drops the same call captured twice (double instrumentation, same scope)', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'in', category: 'http.in', startUnixNano: '0' }),
      span({ spanId: 'a', category: 'http.out', target: 'https://api/x', scope: 'undici', parentSpanId: 'in', startUnixNano: '1000000000' }),
      // +0.5 ms: the same call, a second span emitted by the same instrumentation.
      span({ spanId: 'b', category: 'http.out', target: 'https://api/x', scope: 'undici', parentSpanId: 'in', startUnixNano: '1000500000' }),
    ]);
    expect(diagram?.steps.filter((s) => s.category === 'http.out').map((s) => s.spanId)).toEqual(['a']);
  });

  it('keeps two REAL calls to the same endpoint when they are spaced apart', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'in', category: 'http.in', startUnixNano: '0' }),
      span({ spanId: 'a', category: 'http.out', target: 'https://api/x', scope: 'undici', parentSpanId: 'in', startUnixNano: '1000000000' }),
      // +10 ms: a genuine second call, well beyond the co-emission window.
      span({ spanId: 'b', category: 'http.out', target: 'https://api/x', scope: 'undici', parentSpanId: 'in', startUnixNano: '1010000000' }),
    ]);
    expect(diagram?.steps.filter((s) => s.category === 'http.out').map((s) => s.spanId)).toEqual(['a', 'b']);
  });

  it('does not merge two DIFFERENT database writes on the same schema, even close together', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'in', category: 'http.in', startUnixNano: '0' }),
      span({ spanId: 'a', category: 'db', name: 'INSERT', target: 'appdb', scope: 'mysql', parentSpanId: 'in', startUnixNano: '1000000000', attributes: { 'db.query.text': 'INSERT INTO t (x) VALUES (?)', 'db.query.parameters': '["OPEN"]' } }),
      // +0.5 ms, same schema/scope/parent but DIFFERENT values: two genuine writes.
      span({ spanId: 'b', category: 'db', name: 'INSERT', target: 'appdb', scope: 'mysql', parentSpanId: 'in', startUnixNano: '1000500000', attributes: { 'db.query.text': 'INSERT INTO t (x) VALUES (?)', 'db.query.parameters': '["GRANT"]' } }),
    ]);
    expect(diagram?.steps.filter((s) => s.category === 'db').map((s) => s.spanId)).toEqual(['a', 'b']);
  });

  it('orders the exchanges by the SUT clock, not by reading order', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'late', category: 'db', name: 'SELECT 1', startUnixNano: '30' }),
      span({ spanId: 'early', category: 'http.in', startUnixNano: '10' }),
      span({ spanId: 'mid', category: 'http.out', startUnixNano: '20' }),
    ]);
    expect(diagram?.steps.map((s) => s.spanId)).toEqual(['early', 'mid', 'late']);
  });

  it('puts a parent before its child when the SUT clock starts them together', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'push', category: 'messaging.publish', parentSpanId: 'noise', startUnixNano: '5' }),
      span({ spanId: 'noise', category: 'other', parentSpanId: 'consume', startUnixNano: '5' }),
      span({ spanId: 'consume', category: 'messaging.consume', startUnixNano: '5' }),
    ]);
    expect(diagram?.steps.map((s) => s.spanId)).toEqual(['consume', 'push']);
  });

  it('nests an exchange under its closest kept ancestor, through the noise', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'root', category: 'http.in', startUnixNano: '1' }),
      span({ spanId: 'mw', category: 'other', parentSpanId: 'root', startUnixNano: '2' }),
      span({ spanId: 'query', category: 'db', name: 'SELECT 1', parentSpanId: 'mw', startUnixNano: '3' }),
    ]);
    const depthBySpan = Object.fromEntries((diagram?.steps ?? []).map((s) => [s.spanId, s.depth]));
    expect(depthBySpan).toEqual({ root: 0, query: 1 });
  });

  it('collects the distinct participants in order of first appearance', () => {
    const [diagram] = buildSequenceDiagrams([
      span({ spanId: 'a', category: 'http.out', target: 'api-x', startUnixNano: '1' }),
      span({ spanId: 'b', category: 'db', name: 'SELECT 1', target: 'db-y', startUnixNano: '2' }),
      span({ spanId: 'c', category: 'http.out', target: 'api-x', startUnixNano: '3' }),
    ]);
    expect(diagram?.lifelines).toEqual(['api-x', 'db-y']);
  });

  it('splits the traces into distinct diagrams, ordered by their first exchange', () => {
    const diagrams = buildSequenceDiagrams([
      span({ traceId: 'second', spanId: 'a', category: 'http.in', startUnixNano: '50' }),
      span({ traceId: 'first', spanId: 'b', category: 'http.in', startUnixNano: '10' }),
    ]);
    expect(diagrams.map((d) => d.traceId)).toEqual(['first', 'second']);
  });
});

describe('isWorthShowing', () => {
  it('requires at least two orderable exchanges', () => {
    const [one] = buildSequenceDiagrams([span({ category: 'http.in', startUnixNano: '1' })]);
    expect(isWorthShowing(one!)).toBe(false);
  });

  it('keeps a single service with several calls', () => {
    const [several] = buildSequenceDiagrams([
      span({ spanId: 'a', category: 'http.in', startUnixNano: '1' }),
      span({ spanId: 'b', category: 'db', name: 'SELECT 1', startUnixNano: '2' }),
    ]);
    expect(isWorthShowing(several!)).toBe(true);
  });
});

describe('on a real back-service trace (fixture)', () => {
  const ndjson = readFileSync(join(__dirname, 'fixtures/orders-health.ndjson'), 'utf8');
  const { spans } = readTrace(ndjson.split('\n'));
  const diagrams = buildSequenceDiagrams(spans);

  it('rebuilds one diagram per distinct trace', () => {
    const distinctTraces = new Set(spans.map((s) => s.traceId)).size;
    expect(diagrams.length).toBe(distinctTraces);
  });

  it('finds the real incoming requests among the traces', () => {
    const withEntry = diagrams.filter((d) => d.steps.some((s) => s.category === 'http.in'));
    expect(withEntry.length).toBe(spans.filter((s) => s.category === 'http.in').length);
  });

  it('shows a /v1/health request as http.in first, followed by its database accesses', () => {
    const health = diagrams.find((d) => d.steps.some((s) => s.target === '/v1/health'));
    expect(health).toBeDefined();
    expect(health!.steps[0]?.category).toBe('http.in');
    expect(health!.steps.some((s) => s.category === 'db')).toBe(true);
  });

  it('exposes no internal noise in the model', () => {
    const hasNoise = diagrams.some((d) => d.steps.some((s) => s.category === 'other'));
    expect(hasNoise).toBe(false);
  });

  it('returns the exchanges strictly ordered by the SUT clock', () => {
    for (const diagram of diagrams) {
      for (let i = 1; i < diagram.steps.length; i += 1) {
        const previous = BigInt(diagram.steps[i - 1]!.startUnixNano);
        const current = BigInt(diagram.steps[i]!.startUnixNano);
        expect(previous <= current).toBe(true);
      }
    }
  });
});
