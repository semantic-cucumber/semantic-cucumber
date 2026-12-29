/** A change the run measured, named as a step checked it, or labelled for display beside its real name when none did. */
export interface MeasuredChange {
  readonly system: string;
  readonly systemName?: string;
  readonly partsRead?: readonly string[];
}

/** The real name of what changed: the label shown may shorten it (`inventory:reservations → reserveStock`). */
export function changedPartOf(measured: MeasuredChange): string {
  return measured.systemName ?? measured.system;
}

export function madeByOperation(measured: MeasuredChange, system: string, operation: string): boolean {
  const part = `${system}:${operation}`;
  return changedPartOf(measured) === part || (measured.partsRead?.includes(part) ?? false);
}

/** A change no step checked, made to the part a key names or to one of its leaves: `db:orders.order.created` for `db:orders.order`. */
export function madeUnderKey(measured: MeasuredChange, key: string): boolean {
  return measured.systemName !== undefined && (measured.systemName === key || measured.systemName.startsWith(`${key}.`));
}

const PART_SEPARATORS = [':', '.', ' → ', ' / '];

/**
 * Whether a change no step checked is drawn on the tile of an expected output, by identity alone: its operation, its
 * table, or a part of its system. A change of the same family or of a like-named topic keeps a tile of its own, lest
 * a Box hide what nothing checks; at worst the output is then shown produced and the change beside it.
 */
export function shownOnItsOutput(measured: MeasuredChange, output: { readonly system: string; readonly op?: string; readonly key?: string }): boolean {
  if (output.op !== undefined) return madeByOperation(measured, output.system, output.op);
  if (output.key !== undefined) return measured.system === output.key || madeUnderKey(measured, output.key);
  const name = changedPartOf(measured);
  return name === output.system || PART_SEPARATORS.some((separator) => name.startsWith(`${output.system}${separator}`));
}
