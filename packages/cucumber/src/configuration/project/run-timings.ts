import fs from 'node:fs';

/** The three phases of a run, measured differently: the environment's start, the scenarios, the teardown. */
export type RunPhase = 'up' | 'scenarios' | 'down';

export type PhaseDurations = Readonly<Partial<Record<RunPhase, number>>>;

/** The last runs of each stack, phase by phase: a Postgres stack does not start as fast as a MySQL one. */
export interface RunTimings {
  readonly version: 1;
  readonly stacks: Readonly<Record<string, Readonly<Partial<Record<RunPhase, readonly number[]>>>>>;
}

/** A median of five: one abnormal run does not move the estimate. */
const KEPT_RUNS = 5;

/** Beside the run's other outputs, ignored with them: it describes the project on this machine. */
export const RUN_TIMINGS_FILE = '.run-timings.json';

/** The name a run without a stack is kept under. */
export const NO_STACK = '';

const EMPTY: RunTimings = { version: 1, stacks: {} };

export function readRunTimings(file: string): RunTimings {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<RunTimings>;
    return parsed.version === 1 && typeof parsed.stacks === 'object' && parsed.stacks !== null ? (parsed as RunTimings) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function writeRunTimings(file: string, timings: RunTimings): void {
  fs.writeFileSync(file, `${JSON.stringify(timings, null, 2)}\n`);
}

/** The timings with one more complete run of `stack`, the oldest beyond five dropped. */
export function withRunRecorded(timings: RunTimings, stack: string, durations: PhaseDurations): RunTimings {
  const kept = { ...(timings.stacks[stack] ?? {}) };
  for (const [phase, duration] of Object.entries(durations) as [RunPhase, number][]) {
    kept[phase] = [...(kept[phase] ?? []), Math.round(duration)].slice(-KEPT_RUNS);
  }
  return { version: 1, stacks: { ...timings.stacks, [stack]: kept } };
}

/** What each phase of `stack` is expected to take; a phase without history has no estimate. */
export function expectedDurations(timings: RunTimings, stack: string): PhaseDurations {
  const expected: Partial<Record<RunPhase, number>> = {};
  for (const [phase, durations] of Object.entries(timings.stacks[stack] ?? {}) as [RunPhase, readonly number[]][]) {
    const value = median(durations);
    if (value !== undefined) expected[phase] = value;
  }
  return expected;
}

export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
}

/** How long each scenario is expected to take, by name: what it took last time, else the median of the others. */
export interface ScenarioWeights {
  readonly weights: Readonly<Record<string, number>>;
  /** The weight of a scenario the last run did not play; none without any history. */
  readonly fallback?: number;
  /** What the whole plan should take; none without any history. */
  readonly expectedMs?: number;
}

export function scenarioWeights(previous: readonly { readonly scenario: string; readonly durationMs: number }[], planned: readonly string[]): ScenarioWeights {
  const known = new Map<string, number>();
  for (const run of previous) known.set(run.scenario, Math.max(known.get(run.scenario) ?? 0, run.durationMs));
  const fallback = median([...known.values()]);
  if (fallback === undefined) return { weights: {} };
  const weights: Record<string, number> = {};
  let total = 0;
  for (const name of planned) {
    const weight = known.get(name) ?? fallback;
    weights[name] = weight;
    total += weight;
  }
  return { weights, fallback, expectedMs: total };
}
