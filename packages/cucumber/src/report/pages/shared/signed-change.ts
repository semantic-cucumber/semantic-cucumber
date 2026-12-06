/** A change as a figure says it: its sign, then its size; none for no change. */
export function signed(change: number): string {
  return `${signOf(change)}${Math.abs(change)}`;
}

/** The sign of a change, for a catalog that writes its size as a number of the reader's language. */
export function signOf(change: number): string {
  return change > 0 ? '+' : change < 0 ? '−' : '';
}
