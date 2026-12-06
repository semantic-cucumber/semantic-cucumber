const DAY_MS = 24 * 60 * 60 * 1000;

/** A date as a feature writes it, "3 days ago", as MySQL stores it; any other text is taken as written. */
export function placedAt(written: string | undefined): string | undefined {
  const daysAgo = written?.match(/^(\d+) days? ago$/)?.[1];
  if (daysAgo === undefined) return written;
  return new Date(Date.now() - Number(daysAgo) * DAY_MS).toISOString().slice(0, 19).replace('T', ' ');
}
