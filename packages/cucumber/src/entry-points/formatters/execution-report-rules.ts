/** The attempts that decide each scenario: under --retry, an attempt played again does not count, only its last one. */
export function finalAttempts<Attempt extends { readonly willBeRetried: boolean }>(attempts: readonly Attempt[]): Attempt[] {
  return attempts.filter((attempt) => !attempt.willBeRetried);
}

/** A run started from a report already open writes only the trace, which the open page reads. */
export function persistsTraceOnly(settings: { readonly out?: string; readonly serve?: boolean }): boolean {
  return settings.serve === false && settings.out === undefined;
}

/**
 * `out` alone writes the page, no `out` serves it, and `serve: true` with `out` does both — what `semantic-cucumber
 * run` asks, leaving a report that opens without a server beside the served one.
 */
export function reportDelivery(settings: { readonly out?: string; readonly serve?: boolean }): { write: boolean; serve: boolean } {
  return { write: settings.out !== undefined, serve: settings.out === undefined || settings.serve === true };
}

/** A value computed on first demand and kept for the rest of the run. */
export function analysedOnce<T>(analyse: () => T): () => T {
  let kept: { readonly value: T } | undefined;
  return () => (kept ??= { value: analyse() }).value;
}
