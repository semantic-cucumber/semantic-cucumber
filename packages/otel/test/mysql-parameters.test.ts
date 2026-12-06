import { context, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor, type ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MysqlParametersInstrumentation } from '../src/mysql-parameters';

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });

type Callback = (error: Error | null, rows?: unknown) => void;

class FakeConnection {
  readonly config = { database: 'shop', host: 'db.local', port: 3306 };
  readonly received: unknown[][] = [];
  failWith: Error | null = null;

  query(...args: unknown[]): string {
    return this.answer(args);
  }

  execute(...args: unknown[]): string {
    return this.answer(args);
  }

  private answer(args: unknown[]): string {
    this.received.push(args);
    const callback = args.find((arg): arg is Callback => typeof arg === 'function');
    callback?.(this.failWith, []);
    return 'the query object';
  }
}

function instrumentedConnection(): FakeConnection {
  class Connection extends FakeConnection {}
  const instrumentation = new MysqlParametersInstrumentation();
  instrumentation.setTracerProvider(provider);
  const connectionFile = instrumentation.getModuleDefinitions()[0]?.files[0];
  connectionFile?.patch(Connection, '3.11.0');
  return new Connection();
}

function onlySpan(): ReadableSpan {
  const spans = exporter.getFinishedSpans();
  expect(spans).toHaveLength(1);
  return spans[0] as ReadableSpan;
}

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
});

afterAll(() => {
  context.disable();
});

beforeEach(() => {
  exporter.reset();
});

describe('mysql2 instrumentation with the bound values', () => {
  it('records a prepared statement with its values, the database it reaches, under its verb', () => {
    instrumentedConnection().execute('insert into orders (id, total) values (?, ?)', ['o-1', 42], () => undefined);

    const span = onlySpan();
    expect(span.name).toBe('INSERT');
    expect(span.kind).toBe(SpanKind.CLIENT);
    expect(span.attributes).toEqual({
      'db.system.name': 'mysql',
      'db.namespace': 'shop',
      'server.address': 'db.local',
      'server.port': 3306,
      'db.query.text': 'insert into orders (id, total) values (?, ?)',
      'db.query.parameters': '["o-1",42]',
    });
  });

  it('reads the SQL of a query given as an object, and records no values where none are bound', () => {
    instrumentedConnection().query({ sql: '  select * from orders' }, () => undefined);

    const span = onlySpan();
    expect(span.name).toBe('SELECT');
    expect(span.attributes['db.query.text']).toBe('  select * from orders');
    expect(span.attributes).not.toHaveProperty('db.query.parameters');
  });

  it('cuts values longer than a trace may hold, and says so', () => {
    instrumentedConnection().execute('insert into notes (body) values (?)', ['x'.repeat(5000)], () => undefined);

    const parameters = onlySpan().attributes['db.query.parameters'] as string;
    expect(parameters).toHaveLength(4097);
    expect(parameters.endsWith('…')).toBe(true);
  });

  it('marks the span failed with the error the callback received, and still hands it to the SUT', () => {
    const connection = instrumentedConnection();
    connection.failWith = new Error('Duplicate entry');
    const received: unknown[] = [];

    connection.query('insert into orders (id) values (?)', ['o-1'], (error: Error | null) => received.push(error));

    expect(onlySpan().status).toEqual({ code: SpanStatusCode.ERROR, message: 'Duplicate entry' });
    expect(received).toEqual([connection.failWith]);
  });

  it('ends the span at once for a query without callback, and returns what mysql2 returns', () => {
    const connection = instrumentedConnection();

    expect(connection.query('delete from carts')).toBe('the query object');
    expect(onlySpan().name).toBe('DELETE');
    expect(connection.received).toEqual([['delete from carts']]);
  });

  it('opens the span as a child of the request being served', () => {
    const tracer = provider.getTracer('test');
    const request = tracer.startSpan('POST /orders');

    context.with(trace.setSpan(context.active(), request), () => instrumentedConnection().execute('update orders set total = ?', [1], () => undefined));
    request.end();

    const query = exporter.getFinishedSpans().find((span) => span.name === 'UPDATE');
    expect(query?.parentSpanContext?.spanId).toBe(request.spanContext().spanId);
  });
});
