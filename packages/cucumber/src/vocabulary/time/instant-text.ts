import { Instant } from '@semantic-cucumber/system';
import { DURATION_PATTERN, parseDuration } from './duration';

const AGO = new RegExp(`^(${DURATION_PATTERN}) ago$`);
const AHEAD = new RegExp(`^in (${DURATION_PATTERN})$`);
const NOW = /^(?:just )?now$/;

/**
 * The one grammar of an instant, read in a phrase's `{instant}`, a cell of a DataTable and a seed alike: a duration
 * ago or ahead, `now`, `just now`. `just now` comes first, or a phrase would leave its `just` out of the value.
 */
export const INSTANT_PATTERN = `(?:${DURATION_PATTERN}) ago|in (?:${DURATION_PATTERN})|just now|now`;

/** The instant a text names from the scenario's now, or undefined when it names none. */
export function instantNamed(text: string, scenarioNow: Date): Instant | undefined {
  if (NOW.test(text)) return new Instant(scenarioNow.getTime(), text, 'now');
  const ago = AGO.exec(text);
  if (ago !== null) return new Instant(scenarioNow.getTime() - parseDuration(ago[1] as string).milliseconds, text, 'relative');
  const ahead = AHEAD.exec(text);
  if (ahead !== null) return new Instant(scenarioNow.getTime() + parseDuration(ahead[1] as string).milliseconds, text, 'relative');
  return undefined;
}

export function isNowText(text: string): boolean {
  return NOW.test(text);
}

export function isInstantText(text: string): boolean {
  return NOW.test(text) || AGO.test(text) || AHEAD.test(text);
}

/** How long before or after the scenario's now an instant written this way is, as written: `8 days` of `8 days ago`. */
export function durationWritten(text: string): { readonly duration: string; readonly side: 'ago' | 'ahead' } | undefined {
  const ago = AGO.exec(text);
  if (ago !== null) return { duration: ago[1] as string, side: 'ago' };
  const ahead = AHEAD.exec(text);
  return ahead === null ? undefined : { duration: ahead[1] as string, side: 'ahead' };
}
