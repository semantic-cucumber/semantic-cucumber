/** What a ratchet measures: a function or a file, its key in the baseline and how a problem names it. */
export interface MeasuredSize {
  readonly key: string;
  readonly where: string;
  readonly lines: number;
}

/** What was past the threshold when the guard came in, each at the size it may no longer exceed. */
export type SizeBaseline = Readonly<Record<string, number>>;

export interface SizeRatchet {
  readonly threshold: number;
  /** What to do with a new one past the threshold. */
  readonly remedy: string;
}

export function ratchetProblems(measured: readonly MeasuredSize[], baseline: SizeBaseline, { threshold, remedy }: SizeRatchet): string[] {
  const found = new Map(measured.map((each) => [each.key, each]));
  const tooLong = measured.flatMap((each) => {
    const allowed = baseline[each.key];
    if (allowed === undefined) return each.lines > threshold ? [`${each.where}: ${each.lines} lines, past the ${threshold} allowed — ${remedy}`] : [];
    return each.lines > allowed ? [`${each.where}: ${each.lines} lines, ${each.lines - allowed} more than the ${allowed} the baseline allows — it may only shrink`] : [];
  });
  const stale = Object.keys(baseline).flatMap((key) => {
    const each = found.get(key);
    if (each === undefined) return [`${key}: no longer found — remove it from the baseline`];
    return each.lines <= threshold ? [`${key}: ${each.lines} lines now — remove it from the baseline`] : [];
  });
  return [...tooLong, ...stale];
}

/** The baseline the code holds today: everything past the threshold, at its size. */
export function baselineOf(measured: readonly { readonly key: string; readonly lines: number }[], threshold: number): SizeBaseline {
  return Object.fromEntries(
    measured
      .filter((each) => each.lines > threshold)
      .map((each) => [each.key, each.lines] as const)
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}
