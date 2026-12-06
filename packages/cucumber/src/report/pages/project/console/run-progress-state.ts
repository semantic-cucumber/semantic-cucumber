import {
  progressScenarioWeightOf,
  progressSharesOf,
  runProgressScreenOf,
  runProgressStopOf,
  type ProgressPlan,
  type ProgressState,
  type RunProgressText,
} from './run-progress-view';

/** A phase of the bar: its share, how far it is filled (none until drawn), whether it pulses, how it ended. */
export interface BarSegment {
  readonly phase: string;
  readonly share: number;
  readonly width: string | null;
  readonly pulse: boolean;
  readonly ended: 'failed' | 'halted' | null;
}

/** What the bar of a run shows, and what it holds of the run to draw it. */
export interface ProgressBar {
  readonly run: ProgressState | null;
  readonly segments: readonly BarSegment[];
  readonly stopped: boolean;
  readonly ticking: boolean;
  readonly shown: boolean;
  readonly said: { readonly caption: string; readonly left: string } | null;
}

/** A phase starting, as the run announces it. */
export interface PhaseStart {
  readonly phase: string;
  readonly at?: number;
  readonly total?: number;
  readonly weights?: Readonly<Record<string, number>>;
  readonly fallback?: number;
  readonly expectedMs?: number;
}

export type ProgressEvent =
  | { readonly kind: 'plan'; readonly plan: ProgressPlan }
  | { readonly kind: 'phase'; readonly start: PhaseStart }
  | { readonly kind: 'scenario'; readonly name: string }
  | { readonly kind: 'tick' }
  | { readonly kind: 'fail' }
  | { readonly kind: 'halt' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'hide' };

export const NO_PROGRESS: ProgressBar = { run: null, segments: [], stopped: false, ticking: false, shown: false, said: null };

/**
 * The bar after what the run said, at `now`: the start and the teardown advance with time, the scenarios with each one
 * finished, weighted by its last duration. A failure stops it where the run stopped, in amber; a stop asked, in grey.
 */
export function progressAfter(bar: ProgressBar, event: ProgressEvent, now: number, words: RunProgressText): ProgressBar {
  switch (event.kind) {
    case 'plan':
      return planned(bar, event.plan, now, words);
    case 'phase':
      return phaseStarted(bar, event.start, now, words);
    case 'scenario':
      return scenarioDone(bar, event.name, now, words);
    case 'tick':
      return drawn(bar, now, words);
    case 'fail':
      return stoppedBy(bar, now, words, 'failed');
    case 'halt':
      return stoppedBy({ ...bar, ticking: false }, now, words, 'halted');
    case 'finish':
      return finished({ ...bar, ticking: false });
    case 'hide':
      return { ...bar, shown: false };
  }
}

function planned(bar: ProgressBar, plan: ProgressPlan, now: number, words: RunProgressText): ProgressBar {
  const shares = progressSharesOf(plan);
  const run: ProgressState = { plan, current: null, since: 0, startedAt: plan.at || now, done: 0, doneWeight: 0, scenarios: null, reached: {} };
  const segments = plan.phases.map((phase) => ({ phase, share: shares[phase]!, width: null, pulse: false, ended: null }));
  return drawn({ ...bar, run, segments, stopped: false, shown: true, ticking: true }, now, words);
}

function phaseStarted(bar: ProgressBar, start: PhaseStart, now: number, words: RunProgressText): ProgressBar {
  const run = bar.run;
  if (run === null || bar.stopped || !bar.segments.some((segment) => segment.phase === start.phase)) return bar;
  const before = run.plan.phases.slice(0, run.plan.phases.indexOf(start.phase));
  const scenarios =
    start.phase === 'scenarios'
      ? { total: start.total as number, weights: start.weights || {}, fallback: start.fallback, weight: start.expectedMs || 0 }
      : run.scenarios;
  const completedBar = completed({ ...bar, run: { ...run, current: start.phase, since: start.at || now, scenarios } }, before);
  return drawn(completedBar, now, words);
}

function scenarioDone(bar: ProgressBar, name: string, now: number, words: RunProgressText): ProgressBar {
  const run = bar.run;
  if (run === null || run.scenarios === null || bar.stopped) return bar;
  return drawn({ ...bar, run: { ...run, done: run.done + 1, doneWeight: run.doneWeight + progressScenarioWeightOf(run.scenarios, name) } }, now, words);
}

function drawn(bar: ProgressBar, now: number, words: RunProgressText): ProgressBar {
  const run = bar.run;
  if (run === null || bar.stopped) return bar;
  const screen = runProgressScreenOf(run, now, words);
  const current = screen.current;
  const segments =
    current === null
      ? bar.segments
      : bar.segments.map((segment) => (segment.phase === current.phase ? { ...segment, pulse: current.pulse, width: `${current.width}%` } : segment));
  return { ...bar, run: { ...run, reached: screen.reached }, segments, said: { caption: screen.caption, left: screen.left } };
}

function stoppedBy(bar: ProgressBar, now: number, words: RunProgressText, ended: 'failed' | 'halted'): ProgressBar {
  if (bar.run === null || bar.stopped) return bar;
  const last = drawn(bar, now, words);
  const run = last.run!;
  const segments = last.segments.map((segment) => (segment.phase === run.current ? { ...segment, pulse: false, ended } : segment));
  const stop = runProgressStopOf(run, now, words, ended === 'failed');
  return { ...last, stopped: true, segments, said: { caption: stop.caption ?? last.said?.caption ?? '', left: stop.left } };
}

function finished(bar: ProgressBar): ProgressBar {
  if (bar.run === null || bar.stopped) return bar;
  return { ...completed(bar, bar.run.plan.phases), said: { caption: '', left: '' } };
}

function completed(bar: ProgressBar, phases: readonly string[]): ProgressBar {
  const run = bar.run!;
  const reached = { ...run.reached, ...Object.fromEntries(phases.map((phase) => [phase, 1])) };
  const segments = bar.segments.map((segment) => (phases.includes(segment.phase) ? { ...segment, pulse: false, width: '100%' } : segment));
  return { ...bar, run: { ...run, reached }, segments };
}
