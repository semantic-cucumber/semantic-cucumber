import { randomBytes } from 'node:crypto';

/**
 * The scenario's trace is found by its id, propagated to the SUT through `traceparent`, never by a time window. Only the current id lives here; the scenario→id index must cross the formatter boundary, so it lives in
 * `executionLog` on `globalThis`.
 */

export type TraceIdSource = () => string;

let currentTraceId: string | undefined;

export function newTraceId(): string {
  return randomBytes(16).toString('hex');
}

function newSpanId(): string {
  return randomBytes(8).toString('hex');
}

export function beginScenarioTrace(generate: TraceIdSource = newTraceId): string {
  currentTraceId = generate();
  return currentTraceId;
}

export function endScenarioTrace(): void {
  currentTraceId = undefined;
}

/**
 * A fresh parent id per request: the caller emits no span, it only needs a valid id for the SUT's server span to hang
 * under. Flag `01` asks the SUT to sample.
 */
export function currentTraceparent(): string | undefined {
  if (currentTraceId === undefined) return undefined;
  return `00-${currentTraceId}-${newSpanId()}-01`;
}

export function currentScenarioTraceId(): string | undefined {
  return currentTraceId;
}
