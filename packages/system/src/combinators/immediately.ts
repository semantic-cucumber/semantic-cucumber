/**
 * Read once, at the instant of the `Then`: the budget of an absence whose effect, if it existed, would already be
 * there — a call the service makes before it answers. An absence read too early goes green and nothing shows it, so
 * when to read it is always written: `immediately()`, or `throughout('3s')` when the effect may arrive later.
 */
export interface Immediately {
  readonly readOnce: true;
}

const IMMEDIATELY: Immediately = { readOnce: true };

/**
 * Reads an absence once, at the `Then`. Use `throughout` when the effect could still arrive.
 *
 * ```ts
 * .not.createdIn(orders.tables.orders, immediately())
 * ```
 */
export function immediately(): Immediately {
  return IMMEDIATELY;
}

/** True for what `immediately()` made, false for a window or step options. */
export function isImmediately(value: unknown): value is Immediately {
  return typeof value === 'object' && value !== null && (value as Immediately).readOnce === true;
}
