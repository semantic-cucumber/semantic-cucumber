import { durationMs } from './within';

/**
 * The mirror of `within`: the assertion must pass at every round over the whole window, and stops at the first fault.
 *
 * ```ts
 * Then.Fact('no shipment is created').not.createdIn(shipmentsDb.tables.shipments, throughout('3s'));
 * ```
 *
 * A bounded guarantee, never a proof: three seconds of stability say nothing of the fourth. Opt-in, because it always
 * pays the whole window. A marker rather than a bare number: Cucumber expects its step options after the phrase.
 */
export interface Throughout {
  readonly holdFor: number;
  readonly pollEvery: number;
}

/** Frequent enough to catch a flip, spaced enough not to hammer a database. */
const DEFAULT_POLL = 250;

/**
 * Requires a check to pass during the whole delay, typically an absence. It stops at the first failure, so a check
 * that passes has waited the whole delay. Written `throughout('3s')`, `throughout('3s', '500ms')` to choose how often
 * it reads, or `throughout(3_000, 500)`.
 *
 * ```ts
 * .not.createdIn(orders.tables.orders, throughout('3s'))
 * ```
 */
export function throughout(
  budget: number | `${number}s` | `${number}ms`,
  pollEvery: number | `${number}s` | `${number}ms` = DEFAULT_POLL,
): Throughout {
  return { holdFor: durationMs(budget), pollEvery: durationMs(pollEvery) };
}

export function isThroughout(value: unknown): value is Throughout {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Throughout).holdFor === 'number' &&
    typeof (value as Throughout).pollEvery === 'number'
  );
}

/** The dual of `retrying`: the first fault rethrows at once, since it is the instant the state flipped. */
export async function sustaining(
  run: () => Promise<unknown> | unknown,
  holdFor: number,
  pollEvery: number,
): Promise<void> {
  const deadline = Date.now() + holdFor;

  for (;;) {
    await run();
    if (Date.now() >= deadline) return;
    await new Promise((resolve) => setTimeout(resolve, pollEvery));
  }
}
