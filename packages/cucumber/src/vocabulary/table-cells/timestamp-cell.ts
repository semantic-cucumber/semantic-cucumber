import type { Instant } from '../time/instant';
import { instantExpectationMet, isDateWithoutZone, observedInstant } from '../time/instant-match';
import { instantNamed, isInstantText, isNowText } from '../time/instant-text';
import type { TimeReference } from '../time/scenario-timeline';

/**
 * Whether an observed timestamp is the instant a cell names, by the rule a phrase's `{instant}` follows. Undefined
 * when the cell names no instant or the observed value is not a timestamp: the cell is then compared as any other.
 */
export function timestampCellMatches(cell: string, actual: unknown, reference: TimeReference, readAt: Date = new Date()): boolean | undefined {
  if (observedInstant(actual) === undefined) return undefined;
  const expected = instantNamed(cell, reference.scenarioNow);
  return expected === undefined ? undefined : instantExpectationMet(expected, actual, reference, readAt);
}

/** The instant a seed's cell writes: `now` is the scenario's, set before the act like `3 days ago`. */
export function instantNamedBy(cell: string, scenarioNow: Date): Instant | undefined {
  return instantNamed(cell, scenarioNow);
}

/** Why a date read meets no instant the scenario named, nor a date the author bounded it by: it has no zone, so no instant at all. */
export function dateWithoutZoneHint(column: string, written: string, actual: unknown): string | undefined {
  if (!isDateWithoutZone(actual)) return undefined;
  const ways = [
    'Have the service write its dates with their zone (2026-03-01T10:00:00Z, +01:00)',
    'or turn the value into a Date in the callback of the Then, read in the zone the service writes in',
    ...(isNowText(written) || !isInstantText(written) ? [] : ['or write a fixed date in the Given and the same date in the Then']),
  ];
  return `${column}: "${actual}" has no time zone, so its instant is unknown and cannot be compared to "${written}". ${ways.join(', ')}`;
}
