import type {
  IoCategory,
  SequenceSpanRecord,
  SequenceSpanStatus,
} from '@semantic-cucumber/sequence-format';
import { isSensitiveName, REDACTED } from '@semantic-cucumber/system/internal';
import { sqlVerb } from './sql-statement';

const BOUND_VALUES = 'db.query.parameters';

/**
 * Raw OTel spans include internal noise (middlewares, dns, tcp: category `other`); the diagram shows only exchanges,
 * the SUT's inputs and outputs in their real order. This module filters, orders by the SUT clock and rebuilds
 * nesting; reading is `read-trace`'s job, rendering another's.
 */

export interface SequenceStep {
  spanId: string;
  category: IoCategory;
  name: string;
  target?: string;
  startUnixNano: string;
  endUnixNano: string;
  status: SequenceSpanStatus;
  /**
   * 0 = root. Up through the noise to the nearest kept ancestor: a database call made while handling an incoming
   * request is its child even when middlewares sit between them.
   */
  depth: number;
  /** OTel semantic conventions (method, URL, status, `db.query.text`…), shown on click: measured, never guessed. */
  attributes: Record<string, string | number | boolean>;
}

export interface SequenceDiagram {
  traceId: string;
  /** Ordered by the SUT clock. */
  steps: SequenceStep[];
  /** In order of first appearance. */
  lifelines: string[];
}

/** Reading or writing data; transactions, session config and introspection are plumbing the instrumentation emits. */
const DATA_STATEMENTS = new Set(['select', 'insert', 'update', 'delete', 'merge', 'with']);

/**
 * Internal noise (`other`) does not cross the SUT boundary, and a database shows only data queries: `SET` and
 * `START TRANSACTION` are not use case interactions.
 */
function isExchange(span: SequenceSpanRecord): boolean {
  if (span.category === 'other') return false;
  if (span.category === 'db') return DATA_STATEMENTS.has(sqlVerb(span.attributes, span.name));
  return true;
}

function isBefore(a: SequenceSpanRecord, b: SequenceSpanRecord): boolean {
  return BigInt(a.startUnixNano) < BigInt(b.startUnixNano);
}

/** One per trace, each trace being a triggering exchange; ordered by their first exchange. */
export function buildSequenceDiagrams(spans: SequenceSpanRecord[]): SequenceDiagram[] {
  const byTrace = new Map<string, SequenceSpanRecord[]>();
  for (const span of spans) {
    const group = byTrace.get(span.traceId);
    if (group) group.push(span);
    else byTrace.set(span.traceId, [span]);
  }

  const diagrams: SequenceDiagram[] = [];
  for (const [traceId, group] of byTrace) {
    diagrams.push(buildDiagram(traceId, group));
  }

  diagrams.sort((a, b) => compareByFirstStep(a, b));
  return diagrams;
}

/**
 * Below two ms, two otherwise identical spans are the same call captured twice; observed network latency (several ms)
 * separates real calls, never merged.
 */
const CO_EMISSION_WINDOW_NANOS = 2_000_000n;

/**
 * Two calls with different content never merge, even close in time with the same coarse target: a database target is
 * the schema, shared by every query.
 */
function coEmissionDiscriminator(span: SequenceSpanRecord): string {
  const attributes = span.attributes ?? {};
  const parts = [
    attributes['url.path'],
    attributes['db.query.text'],
    attributes['db.query.parameters'],
  ];
  return parts.filter((part) => part !== undefined).join('|');
}

/**
 * Some OTel instrumentations emit two spans for one call (undici, one per `fetch`/`undici` layer): same parent,
 * target and scope, started within nanoseconds. Only one is kept.
 */
function withoutCoEmittedDuplicates(spans: SequenceSpanRecord[]): SequenceSpanRecord[] {
  const kept: SequenceSpanRecord[] = [];
  const lastStartByGroup = new Map<string, bigint>();
  for (const span of spans) {
    const groupKey = `${span.parentSpanId ?? ''}|${span.category}|${span.target ?? span.name}|${span.scope ?? ''}|${coEmissionDiscriminator(span)}`;
    const start = BigInt(span.startUnixNano);
    const previous = lastStartByGroup.get(groupKey);
    if (previous !== undefined && start - previous < CO_EMISSION_WINDOW_NANOS) continue;
    lastStartByGroup.set(groupKey, start);
    kept.push(span);
  }
  return kept;
}

function buildDiagram(traceId: string, group: SequenceSpanRecord[]): SequenceDiagram {
  const bySpanId = new Map(group.map((span) => [span.spanId, span]));
  const kept = withoutCoEmittedDuplicates(
    group.filter(isExchange).sort(orderByStartThenAncestry(bySpanId)),
  );

  const depthOf = new Map<string, number>();
  for (const span of kept) {
    depthOf.set(span.spanId, depthFor(span, bySpanId, depthOf));
  }

  const lifelines: string[] = [];
  const steps: SequenceStep[] = kept.map((span) => {
    if (span.target !== undefined && !lifelines.includes(span.target)) {
      lifelines.push(span.target);
    }
    return toStep(span, depthOf.get(span.spanId) ?? 0);
  });

  return { traceId, steps, lifelines };
}

/** The nearest kept ancestor's depth + 1, climbing through noise spans up to a kept ancestor or the root. */
function depthFor(
  span: SequenceSpanRecord,
  bySpanId: Map<string, SequenceSpanRecord>,
  depthOf: Map<string, number>,
): number {
  let parentId = span.parentSpanId;
  while (parentId !== undefined) {
    const parentDepth = depthOf.get(parentId);
    if (parentDepth !== undefined) return parentDepth + 1;
    parentId = bySpanId.get(parentId)?.parentSpanId;
  }
  return 0;
}

function toStep(span: SequenceSpanRecord, depth: number): SequenceStep {
  const step: SequenceStep = {
    spanId: span.spanId,
    category: span.category,
    name: span.name,
    startUnixNano: span.startUnixNano,
    endUnixNano: span.endUnixNano,
    status: span.status,
    depth,
    attributes: withoutBoundSecrets(span.attributes),
  };
  if (span.target !== undefined) step.target = span.target;
  return step;
}

// The values bound to a statement are positional: only the statement tells that one of them is a secret.
function withoutBoundSecrets(attributes: SequenceStep['attributes']): SequenceStep['attributes'] {
  if (attributes[BOUND_VALUES] === undefined) return attributes;
  const identifiers = String(attributes['db.query.text'] ?? '').match(/[A-Za-z_]\w*/g) ?? [];
  return identifiers.some(isSensitiveName) ? { ...attributes, [BOUND_VALUES]: REDACTED } : attributes;
}

function orderByStart(a: SequenceSpanRecord, b: SequenceSpanRecord): number {
  if (isBefore(a, b)) return -1;
  if (isBefore(b, a)) return 1;
  return 0;
}

function ancestorCount(span: SequenceSpanRecord, bySpanId: Map<string, SequenceSpanRecord>): number {
  let count = 0;
  let parentId = span.parentSpanId;
  while (parentId !== undefined && bySpanId.has(parentId)) {
    count++;
    parentId = bySpanId.get(parentId)?.parentSpanId;
  }
  return count;
}

/**
 * Some SUT clocks are millisecond-grained: a parent and its child often share a start. The
 * exporter writes a child before its parent (it ends first), so on a tie the parent must win.
 */
function orderByStartThenAncestry(
  bySpanId: Map<string, SequenceSpanRecord>,
): (a: SequenceSpanRecord, b: SequenceSpanRecord) => number {
  return (a, b) => orderByStart(a, b) || ancestorCount(a, bySpanId) - ancestorCount(b, bySpanId);
}

function compareByFirstStep(a: SequenceDiagram, b: SequenceDiagram): number {
  const first = a.steps[0];
  const second = b.steps[0];
  if (!first || !second) return 0;
  if (BigInt(first.startUnixNano) < BigInt(second.startUnixNano)) return -1;
  if (BigInt(second.startUnixNano) < BigInt(first.startUnixNano)) return 1;
  return 0;
}

/** Two orderable exchanges are enough: a single service with several calls deserves it too. */
export function isWorthShowing(diagram: SequenceDiagram): boolean {
  return diagram.steps.length >= 2;
}
