const MILLISECONDS_PER_UNIT = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
} as const;

type DurationUnit = keyof typeof MILLISECONDS_PER_UNIT;

/** How a scenario writes a small count: "an hour", "two weeks". Closed: beyond twelve, people write digits. */
const COUNT_WORDS: Readonly<Record<string, number>> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const COUNT = `\\d+|${Object.keys(COUNT_WORDS).join('|')}`;
const UNIT = Object.keys(MILLISECONDS_PER_UNIT).join('|');

/** `8 days`, `an hour`, `two weeks`: a count, in digits or words, and an English unit, singular or plural. */
export const DURATION_PATTERN = `(?:${COUNT}) (?:${UNIT})s?`;

/** What `{duration}` holds: a length, a delay or a time kept. A moment is an `{instant}`, read by `instant-text.ts`. */
export class Duration {
  constructor(readonly milliseconds: number) {}
}

export function parseDuration(text: string): Duration {
  const match = new RegExp(`^(${COUNT}) (${UNIT})s?$`).exec(text.trim());
  if (match === null) {
    throw new Error(
      `"${text}" is not a duration: write a count (8, or a word from "a" to "twelve") and second(s), minute(s), hour(s), day(s) or week(s).`,
    );
  }
  const [, count = '', unit = ''] = match;
  return new Duration(countOf(count) * MILLISECONDS_PER_UNIT[unit as DurationUnit]);
}

function countOf(count: string): number {
  return COUNT_WORDS[count] ?? Number(count);
}
