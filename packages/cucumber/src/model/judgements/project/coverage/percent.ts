/** The levels a coverage's colour tells, settled on 29/10: a percentage shown never rounds up onto one. */
export const COVERAGE_THRESHOLDS = { mid: 50, high: 80, full: 100 } as const;

const NEVER_REACHED_BY_ROUNDING = [COVERAGE_THRESHOLDS.mid, COVERAGE_THRESHOLDS.high, COVERAGE_THRESHOLDS.full];

export function shownPercent(exact: number): number {
  const rounded = Math.round(exact * 10) / 10;
  if (rounded === 0 && exact > 0) return 0.1;
  const roundsOntoAThreshold = NEVER_REACHED_BY_ROUNDING.some((threshold) => exact < threshold && rounded >= threshold);
  return roundsOntoAThreshold ? Math.floor(exact * 10) / 10 : rounded;
}

export function percentOf(part: number, whole: number): number {
  return shownPercent((100 * part) / whole);
}

/** How far a percentage moved between two shown ones, to their tenth: a difference of floats would show its error. */
export function pointsBetween(from: number, to: number): number {
  return Math.round((to - from) * 10) / 10;
}
