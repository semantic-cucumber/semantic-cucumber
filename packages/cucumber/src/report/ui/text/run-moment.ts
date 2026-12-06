import type { Locale } from '../../../i18n/locale';

const RECENT_DAYS = 7;

/**
 * When a run happened, as a person says it: the day and the time in words, and how long ago while it is recent,
 * since its freshness is what decides whether to run again.
 */
export function spokenRunMoment(at: Date, now: Date, locale: string, timeZone?: string): string {
  const absolute = spokenMoment(at, locale, timeZone);
  const minutes = Math.round((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 0 || minutes >= RECENT_DAYS * 24 * 60) return absolute;
  return `${absolute} (${spokenAgo(at, now, locale)})`;
}

/** A moment in words, « Tuesday, November 4 at 10:32 ». */
export function spokenMoment(at: Date, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(at);
}

/** How long ago a moment was, in the largest unit that fits: minutes, hours, days, then months. */
export function spokenAgo(at: Date, now: Date, locale: string): string {
  const minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const hours = Math.round(minutes / 60);
  const days = Math.round(minutes / (24 * 60));
  if (minutes < 60) return relative.format(-minutes, 'minute');
  if (hours < 24) return relative.format(-hours, 'hour');
  if (days < 30) return relative.format(-days, 'day');
  return relative.format(-Math.round(days / 30), 'month');
}

/** A day as the home says it, « 5 octobre ». */
export function spokenDay(at: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(at));
}
