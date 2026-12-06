import { context, SpanKind, SpanStatusCode, type Span } from '@opentelemetry/api';
import {
  InstrumentationBase,
  InstrumentationNodeModuleDefinition,
  InstrumentationNodeModuleFile,
  isWrapped,
} from '@opentelemetry/instrumentation';

/**
 * The standard mysql2 instrumentation records only the prepared SQL, never the bound values: two writes to one table
 * look alike and an arrow cannot show what it wrote. Its span is started without being made active, out of a wrapper's
 * reach, so this module owns the span (same callback/stream branches) and register.ts turns the standard one off.
 */

/** JSON, the counterpart of the SQL's `?`. */
const DB_QUERY_PARAMETERS = 'db.query.parameters';

const MYSQL2_VERSIONS = ['>=1.4.2 <4'];
const MAX_PARAMETERS_LENGTH = 4096;

function sqlTextOf(query: unknown): string {
  if (typeof query === 'string') return query;
  if (query !== null && typeof query === 'object' && typeof (query as { sql?: unknown }).sql === 'string') {
    return (query as { sql: string }).sql;
  }
  return '';
}

/** Readable as a span name. */
function spanNameOf(query: unknown): string {
  const verb = sqlTextOf(query).trimStart().split(/\s+/, 1)[0]?.toUpperCase();
  return verb || 'query';
}

/** Only the array form (prepared). */
function boundValuesOf(args: unknown[]): unknown[] | undefined {
  return Array.isArray(args[1]) ? (args[1] as unknown[]) : undefined;
}

/** Bounded: a trace is a file. */
function serializeParameters(values: unknown[]): string | undefined {
  try {
    const json = JSON.stringify(values);
    return json.length > MAX_PARAMETERS_LENGTH ? `${json.slice(0, MAX_PARAMETERS_LENGTH)}…` : json;
  } catch {
    return undefined;
  }
}

function connectionAttributes(connection: unknown): Record<string, string | number> {
  const config = (connection as { config?: Record<string, unknown> })?.config ?? {};
  const attributes: Record<string, string | number> = { 'db.system.name': 'mysql' };
  if (typeof config.database === 'string') attributes['db.namespace'] = config.database;
  if (typeof config.host === 'string') attributes['server.address'] = config.host;
  if (typeof config.port === 'number') attributes['server.port'] = config.port;
  return attributes;
}

function once(fn: (error?: unknown) => void): (error?: unknown) => void {
  let called = false;
  return (error) => {
    if (called) return;
    called = true;
    fn(error);
  };
}

export class MysqlParametersInstrumentation extends InstrumentationBase {
  constructor() {
    super('@semantic-cucumber/otel/mysql-parameters', '0.0.0', {});
  }

  protected init(): InstrumentationNodeModuleDefinition[] {
    const patch = (prototype: Record<string, unknown>): void => {
      for (const method of ['query', 'execute'] as const) {
        if (typeof prototype[method] !== 'function') continue;
        if (isWrapped(prototype[method])) this._unwrap(prototype, method);
        this._wrap(prototype, method, this.wrapQuery());
      }
    };
    const unpatch = (prototype: Record<string, unknown>): void => {
      for (const method of ['query', 'execute'] as const) {
        if (isWrapped(prototype[method])) this._unwrap(prototype, method);
      }
    };
    return [
      new InstrumentationNodeModuleDefinition('mysql2', MYSQL2_VERSIONS, undefined, undefined, [
        new InstrumentationNodeModuleFile(
          'mysql2/lib/connection.js',
          MYSQL2_VERSIONS,
          (moduleExports) => {
            const prototype = (moduleExports as { prototype?: Record<string, unknown> })?.prototype ?? moduleExports;
            patch(prototype as Record<string, unknown>);
            return moduleExports;
          },
          (moduleExports) => {
            if (moduleExports === undefined) return;
            const prototype = (moduleExports as { prototype?: Record<string, unknown> })?.prototype ?? moduleExports;
            unpatch(prototype as Record<string, unknown>);
          },
        ),
      ]),
    ];
  }

  /** A child of the incoming request's span, as in the standard instrumentation; any error of ours leaves the SUT's call intact. */
  private wrapQuery() {
    const self = this;
    return (originalRaw: unknown) => {
      const original = originalRaw as (...args: unknown[]) => unknown;
      return function instrumentedQuery(this: unknown, ...args: unknown[]): unknown {
        let span: Span;
        try {
          const values = boundValuesOf(args);
          const attributes: Record<string, string | number> = {
            ...connectionAttributes(this),
            'db.query.text': sqlTextOf(args[0]),
          };
          if (values) {
            const serialized = serializeParameters(values);
            if (serialized !== undefined) attributes[DB_QUERY_PARAMETERS] = serialized;
          }
          span = self.tracer.startSpan(
            spanNameOf(args[0]),
            { kind: SpanKind.CLIENT, attributes },
            context.active(),
          );
        } catch {
          // Our instrumentation must never break a query of the SUT.
          return original.apply(this, args);
        }

        const endSpan = once((error) => {
          if (error) span.setStatus({ code: SpanStatusCode.ERROR, message: (error as Error)?.message });
          span.end();
        });

        const callbackIndex = typeof args[1] === 'function' ? 1 : typeof args[2] === 'function' ? 2 : -1;
        if (callbackIndex >= 0) {
          const originalCallback = args[callbackIndex] as (...cbArgs: unknown[]) => unknown;
          args[callbackIndex] = function patchedCallback(this: unknown, ...cbArgs: unknown[]): unknown {
            endSpan(cbArgs[0]);
            return originalCallback.apply(this, cbArgs);
          };
        }

        const result = original.apply(this, args);
        // Without a callback, end now rather than leave a span never exported.
        if (callbackIndex < 0) endSpan();
        return result;
      };
    };
  }
}
