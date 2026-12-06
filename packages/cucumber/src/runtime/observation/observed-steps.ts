import type { MessageKey, Translate } from '../../i18n';
import type { Touch, ObservedStep, PlayedStep, ObservedScenario } from '../../model/facts/run/observed-run';

/** One kind of resource followed from step to step: tables, mocks, topics. */
export interface StepWatcher {
  start(): Promise<void>;
  /** What moved since the last call, or since `start`. */
  next(): Promise<readonly Touch[]>;
  /** What it could not follow, and why. */
  unwatched?(): readonly string[];
}

/** What the hooks need to observe each step of a scenario. */
export interface StepObserving {
  beginScenario(): Promise<void>;
  endStep(step: PlayedStep): Promise<void>;
  finish(): ObservedScenario;
}

export class StepObservation implements StepObserving {
  private steps: ObservedStep[] = [];
  private spent = 0;
  private readonly unwatchedInRun = new Set<string>();

  constructor(
    private readonly watchers: readonly StepWatcher[],
    private readonly now: () => number = () => performance.now(),
  ) {}

  async beginScenario(): Promise<void> {
    this.steps = [];
    await this.timed(async () => {
      for (const watcher of this.watchers) await watcher.start();
    });
  }

  async endStep(step: PlayedStep): Promise<void> {
    const touched = await this.timed(async () => {
      const seen: Touch[] = [];
      for (const watcher of this.watchers) seen.push(...(await watcher.next()));
      return seen;
    });
    this.steps.push({ ...step, touched });
  }

  finish(): ObservedScenario {
    const unwatched = this.watchers.flatMap((watcher) => watcher.unwatched?.() ?? []);
    for (const reason of unwatched) this.unwatchedInRun.add(reason);
    return { steps: [...this.steps], ...(unwatched.length === 0 ? {} : { unwatched }) };
  }

  /** What could not be watched in any scenario of the run, each reason once. */
  unwatched(): readonly string[] {
    return [...this.unwatchedInRun];
  }

  spentMs(): number {
    return this.spent;
  }

  private async timed<T>(work: () => Promise<T>): Promise<T> {
    const started = this.now();
    try {
      return await work();
    } finally {
      this.spent += this.now() - started;
    }
  }
}

export function observationNotice(spentMs: number, unwatched: readonly string[], translate: Translate<MessageKey>): string {
  const spent = spentMs < 1000 ? `${Math.round(spentMs)} ms` : `${(spentMs / 1000).toFixed(1)} s`;
  return [translate('run.observeCost', { spent }), ...unwatched.map((reason) => translate('run.observeUnwatched', { reason }))].join('\n');
}
