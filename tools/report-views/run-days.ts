/** A service stamps the day of the run, with no hour, in what it returns: read as a replay, that day is no change. */
export function daysOfTheRun(facts: unknown): ReadonlySet<string> {
  const runs = (facts as { run?: { runs?: readonly { endedAt?: string }[] } }).run?.runs ?? [];
  return new Set(runs.flatMap((run) => (run.endedAt === undefined ? [] : [new Date(run.endedAt).toISOString().slice(0, 10)])));
}

export function withoutTheDays(value: unknown, days: ReadonlySet<string>): unknown {
  if (typeof value === 'string') return [...days].reduce((text, day) => text.split(day).join('<day of the run>'), value);
  if (Array.isArray(value)) return value.map((item) => withoutTheDays(item, days));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, withoutTheDays(inner, days)]));
}
