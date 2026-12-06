import { markedLine } from '../../../support/run-stream';
import type { PhaseDurations, RunPhase, ScenarioWeights } from '../../../configuration/project/run-timings';

/** What the page draws its bar from, at the start of a run: the phases this run has, and what each should take. */
export interface ProgressPlan {
  readonly phases: readonly RunPhase[];
  readonly expected: PhaseDurations;
}

/**
 * When an event happened, in epoch milliseconds: a page that joins the run late gets the events replayed at once,
 * and counts the time from them rather than from their arrival.
 */
export interface Stamped {
  readonly at?: number;
}

/** A phase begins; the scenarios' carries how many Cucumber will play, filters applied, and their weights. */
export type PhaseStart =
  | { readonly phase: 'up' | 'down' }
  | ({ readonly phase: 'scenarios'; readonly total: number } & ScenarioWeights);

function planEvent(plan: ProgressPlan & Stamped): string {
  return markedLine('plan', plan);
}

function phaseEvent(start: PhaseStart & Stamped): string {
  return markedLine('phase', start);
}

/** The phases of a run: a start only with something to raise, a teardown only with something to stop. */
export function phasesOf(env: { readonly up?: string; readonly start?: string; readonly health?: string; readonly down?: string } | undefined): RunPhase[] {
  return [
    ...(env?.up !== undefined || env?.start !== undefined || env?.health !== undefined ? (['up'] as const) : []),
    'scenarios',
    ...(env?.down !== undefined || env?.start !== undefined ? (['down'] as const) : []),
  ];
}

/**
 * The phases of one run as they go: each start announced to the page (a run started from it), each duration kept
 * for the next runs' estimate.
 */
export class PhaseRecorder {
  private current: { readonly phase: RunPhase; readonly since: number } | undefined;
  private readonly measured: Partial<Record<RunPhase, number>> = {};

  constructor(
    private readonly announce: (line: string) => void,
    private readonly now: () => number = Date.now,
  ) {}

  plan(plan: ProgressPlan): void {
    this.announce(planEvent({ ...plan, at: this.now() }));
  }

  begin(start: PhaseStart): void {
    this.end();
    this.current = { phase: start.phase, since: this.now() };
    this.announce(phaseEvent({ ...start, at: this.current.since }));
  }

  end(): void {
    if (this.current === undefined) return;
    this.measured[this.current.phase] = this.now() - this.current.since;
    this.current = undefined;
  }

  durations(): PhaseDurations {
    return { ...this.measured };
  }
}
