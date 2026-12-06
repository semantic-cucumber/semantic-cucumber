import type { ScenarioClock } from './scenario-clock';

/** What a timestamp cell is read against: the scenario's now, and the start of its first `When` once it began. */
export interface TimeReference {
  readonly scenarioNow: Date;
  readonly actStartedAt?: Date;
}

/**
 * Scenarios run one at a time in a process, so the current one is held here and the assertions reach it without a
 * World passed to them. Its now is the one `{instant}` uses: `3 days ago` means the same in a phrase
 * and in a cell.
 */
export class ScenarioTimeline {
  private world: unknown;
  private actStartedAt: Date | undefined;
  private clock: ScenarioClock | undefined;

  follow(clock: ScenarioClock): void {
    this.clock = clock;
  }

  stepStarts(world: unknown, isAction: boolean, at: Date = new Date()): void {
    if (world !== this.world) {
      this.world = world;
      this.actStartedAt = undefined;
    }
    if (isAction && this.actStartedAt === undefined) this.actStartedAt = at;
  }

  reference(): TimeReference {
    const scenarioNow = this.clock?.nowOf(this.world) ?? new Date();
    return this.actStartedAt === undefined ? { scenarioNow } : { scenarioNow, actStartedAt: this.actStartedAt };
  }
}

export const scenarioTimeline = new ScenarioTimeline();
