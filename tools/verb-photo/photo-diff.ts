export interface PhotoComparison {
  /** Keys whose value changes from one run to the next: dropped at every depth before comparing. */
  readonly volatile: readonly string[];
  /** The photo before as the intended change rewrites it: what the photo after must equal. */
  readonly expected?: (before: unknown) => unknown;
  readonly limit?: number;
  readonly unordered?: boolean;
  /** Starts of paths two runs of the same state already differ on: a difference under one says nothing of the change. */
  readonly noise?: readonly string[];
}

export interface StableFormOptions {
  /** Lists compared as the items they hold: a run does not keep the order it records them in. */
  readonly unordered?: boolean;
}

/** The photo without its volatile keys, the keys of each object ordered. */
export function stableForm(value: unknown, volatile: readonly string[], options: StableFormOptions = {}): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => stableForm(item, volatile, options));
    return options.unordered === true ? items.map((item) => [JSON.stringify(item), item] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, item]) => item) : items;
  }
  if (typeof value !== 'object' || value === null) return value;
  const kept = Object.keys(value)
    .filter((key) => !volatile.includes(key))
    .sort()
    .map((key) => [key, stableForm((value as Record<string, unknown>)[key], volatile, options)]);
  return Object.fromEntries(kept);
}

/** Each value of the photo after that is not what the expected change makes of the photo before, by its path. */
export function photoDifferences(before: unknown, after: unknown, comparison: PhotoComparison): string[] {
  const expected = comparison.expected === undefined ? before : comparison.expected(before);
  const found: string[] = [];
  const options = { unordered: comparison.unordered };
  collectDifferences(stableForm(expected, comparison.volatile, options), stableForm(after, comparison.volatile, options), '', found);
  const noise = comparison.noise ?? [];
  const meaningful = found.filter((line) => !noise.some((path) => line.startsWith(path)));
  const limit = comparison.limit ?? Number.POSITIVE_INFINITY;
  return meaningful.length <= limit ? meaningful : [...meaningful.slice(0, limit), `… and ${meaningful.length - limit} more`];
}

/** The runs of a run file by their scenario, so that a difference names the scenario and not a place in a list. */
export function keyedRuns(runs: readonly { readonly feature: string; readonly line: number }[]): Record<string, unknown> {
  const keyed: Record<string, unknown> = {};
  for (const run of runs) {
    const scenario = `${run.feature}:${run.line}`;
    let key = scenario;
    for (let played = 2; key in keyed; played += 1) key = `${scenario} #${played}`;
    keyed[key] = run;
  }
  return keyed;
}

const ABSENT = Symbol('absent');

function collectDifferences(before: unknown, after: unknown, path: string, found: string[]): void {
  if (isContainer(before) && isContainer(after) && Array.isArray(before) === Array.isArray(after)) {
    for (const key of keysOf(before, after)) {
      collectDifferences(entryOf(before, key), entryOf(after, key), Array.isArray(before) ? `${path}[${key}]` : path === '' ? key : `${path}.${key}`, found);
    }
    return;
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) found.push(`${path}: ${shown(before)} → ${shown(after)}`);
}

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return typeof value === 'object' && value !== null;
}

function keysOf(before: object, after: object): string[] {
  if (Array.isArray(before) && Array.isArray(after)) return Array.from({ length: Math.max(before.length, after.length) }, (_, index) => String(index));
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
}

function entryOf(container: object, key: string): unknown {
  return key in container ? (container as Record<string, unknown>)[key] : ABSENT;
}

function shown(value: unknown): string {
  return value === ABSENT ? '(absent)' : JSON.stringify(value);
}
