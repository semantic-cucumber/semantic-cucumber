/**
 * For effects that land after the `When` returns (a message consumer, a socket notification): the mark does not move,
 * so asking the delta again still measures from the same point.
 *
 * ```ts
 * Then.Fact('the parcel is labelled').changedIn(shipmentsDb.tables.shipments, within('20s'), (shipments) => shipments.updated.should.contain({ after: { status: 'labelled' } }));
 * ```
 *
 * The sentence is retried, never a slice waited for in its place: waiting for a row then asserting something else is a
 * race that passes most of the time. Opt-in: making every sentence retryable would turn each real failure into a slow
 * one and hide the sequencing faults integration tests exist to expose. A marker rather than a bare number:
 * Cucumber expects its step options after the phrase.
 */
export interface Within {
  readonly retryFor: number;
}

/**
 * Retries a check until it passes or the delay is over, for an effect that lands after the `When`. Written
 * `within(20_000)`, `within('20s')` or `within('500ms')`.
 *
 * ```ts
 * .createdIn(orders.tables.orders, within('5s'), (created) => created.should.haveCount(1))
 * ```
 */
export function within(budget: number | `${number}s` | `${number}ms`): Within {
  return { retryFor: durationMs(budget) };
}

export function durationMs(budget: number | `${number}s` | `${number}ms`): number {
  return typeof budget === 'number' ? budget : millisecondsOf(budget);
}

export function isWithin(value: unknown): value is Within {
  return typeof value === 'object' && value !== null && typeof (value as Within).retryFor === 'number';
}

function millisecondsOf(budget: string): number {
  const match = /^(\d+)(ms|s)$/.exec(budget);
  if (match === null) throw unreadable(budget);

  return Number(match[1]) * (match[2] === 's' ? 1000 : 1);
}

function unreadable(budget: string): Error {
  return new Error(
    `"${budget}" is not a duration: expected a number of milliseconds, "20s" or "500ms".`,
  );
}

/** Rethrows the last error, not the first: it describes the state when the wait gave up. */
export async function retrying<R>(run: () => Promise<R> | R, budget: number): Promise<R> {
  const deadline = Date.now() + budget;
  let lastError: unknown;
  let attempt = 0;

  for (;;) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (Date.now() >= deadline) throw lastError;
      await new Promise((resolve) => setTimeout(resolve, PACE[Math.min(attempt, PACE.length - 1)]));
      attempt += 1;
    }
  }
}

// What a check waits for usually lands a few milliseconds after the act: retried soon, it costs that, not a whole
// interval. What takes longer is retried every 100 ms, so a system is not hammered while we wait.
const PACE = [5, 10, 20, 50, 100] as const;
