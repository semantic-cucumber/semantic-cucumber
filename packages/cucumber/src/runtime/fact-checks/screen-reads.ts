import type { AnyObservable, Movement } from '../observation/observation';

/** A read of the screen, with the rank of the step whose check made it among the steps of its scenario. */
export interface ScreenRead extends Movement {
  readonly step: number;
}

/**
 * What a state check of the screen read when it passed: neither a change nor its absence, yet what the report shows
 * of that output. One read per element and per step, the last one, the read a `within` passed on: two Then reading
 * one element each keep theirs, or the second would be shown what the first read.
 */
export class ScreenReads {
  private reads: ScreenRead[] = [];
  private step = 0;

  enterStep(rank: number): void {
    this.step = rank;
  }

  note(element: AnyObservable, shown: unknown): void {
    this.reads = [...this.reads.filter((read) => read.system !== element || read.step !== this.step), { system: element, delta: shown, step: this.step }];
  }

  /** The reads of the scenario closing, forgotten as they are taken. */
  take(): ScreenRead[] {
    const taken = this.reads;
    this.reads = [];
    return taken;
  }
}

/** One for the run, like `currentObservation`: a check notes what it read without a dependency passed on each call. */
export const currentScreenReads = new ScreenReads();
