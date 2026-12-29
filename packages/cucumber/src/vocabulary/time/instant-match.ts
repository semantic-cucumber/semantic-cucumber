import { Instant, type InstantExpectation } from './instant';
import type { TimeReference } from './scenario-timeline';

// A column often keeps whole seconds only: a timestamp written at 10:00:00.900 reads 10:00:00.
const PRECISION_MS = 1_000;

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const DATE_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Whether a value read meets an instant the scenario named, the one rule of a cell, a phrase and a value written in
 * code. `now` is written by the application during the When, so it falls between the start of the act and the
 * reading; any other instant is set by the scenario, read within a second. A bound keeps that second of margin.
 */
export function instantExpectationMet(expected: InstantExpectation, actual: unknown, reference: TimeReference, readAt: Date = new Date()): boolean {
  const observed = zonedInstantOf(actual);
  if (observed === undefined) return false;
  const time = observed.getTime();
  const { earliest, latest } = windowOf(expected instanceof Instant ? expected : expected.instant, reference, readAt);
  if (expected instanceof Instant) return time >= earliest && time <= latest;
  return expected.side === 'later' ? time >= earliest : time <= latest;
}

function windowOf(instant: Instant, reference: TimeReference, readAt: Date): { readonly earliest: number; readonly latest: number } {
  if (instant.kind === 'now') return { earliest: (reference.actStartedAt ?? reference.scenarioNow).getTime() - PRECISION_MS, latest: readAt.getTime() + PRECISION_MS };
  return { earliest: instant.getTime() - PRECISION_MS, latest: instant.getTime() + PRECISION_MS };
}

/** The instant a value read stands for, none for a text without zone: it names an instant only where it was written. */
export function zonedInstantOf(actual: unknown): Date | undefined {
  return isDateWithoutZone(actual) ? undefined : observedInstant(actual);
}

/** The instant a value read stands for: a Date, or a text that names its zone. A number is never read as one: it may be a count. */
export function observedInstant(actual: unknown): Date | undefined {
  if (actual instanceof Date) return Number.isNaN(actual.getTime()) ? undefined : actual;
  if (typeof actual !== 'string' || !ISO_INSTANT.test(actual.trim())) return undefined;
  const parsed = new Date(withMinutesOfOffset(actual.trim()));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

// Such a text stands for an instant on the machine that wrote it only: read at the local time of the process, the
// verdict would change from one machine to the next.
export function isDateWithoutZone(actual: unknown): actual is string {
  return typeof actual === 'string' && DATE_WITHOUT_ZONE.test(actual.trim());
}

// An offset of hours alone after a T (…T11:00:06+01) is no ISO form a Date reads: its minutes are written out.
function withMinutesOfOffset(text: string): string {
  return /T.*[+-]\d{2}$/.test(text) ? `${text}:00` : text;
}
