import type { AnyObservable, ScenarioObservation } from '../observation/observation';
import { entriesRead, type EntriesRead } from './entries-read';
import { isKeptByTheBrowser } from './kept-by-the-browser';
import { currentScreenReads } from './screen-reads';
import { stepPatternKey, type StepPattern } from '../../vocabulary/steps/step-pattern';

export interface EffectEntry {
  readonly pattern: StepPattern;
  readonly system: AnyObservable;
}

/**
 * Holds systems, not categories: a category could not tell which of two databases a phrase observes. The category is a
 * property of the system.
 */
export class EffectRegistry {
  private readonly recorded: EffectEntry[] = [];
  private readonly mentioned = new Set<string>();
  private readonly awaited: EffectEntry[] = [];
  private readonly withFormerBody = new Map<string, StepPattern>();

  record(entry: EffectEntry): void {
    this.recorded.push(entry);
  }

  /** A system a phrase waits for before it reads: marked like the others, never one it verifies. */
  recordAwaited(entry: EffectEntry): void {
    this.awaited.push(entry);
  }

  /** The phrase keeps a former body: in an inherited scenario that body plays, and consults nothing. */
  declareFormerBody(pattern: StepPattern): void {
    this.withFormerBody.set(stepPatternKey(pattern), pattern);
  }

  /** In an inherited scenario, this step plays the former body its phrase keeps. */
  playsFormerBody(text: string, matches: (text: string, pattern: StepPattern) => boolean): boolean {
    return [...this.withFormerBody.values()].some((pattern) => matches(text, pattern));
  }

  entries(): readonly EffectEntry[] {
    return [...this.recorded];
  }

  systemsOf(pattern: StepPattern): AnyObservable[] {
    const key = stepPatternKey(pattern);

    return this.recorded
      .filter((entry) => stepPatternKey(entry.pattern) === key)
      .map((entry) => entry.system);
  }

  /** What is missing here is declared but unobserved: the finding says it once for the corpus, not per scenario. */
  measured(): Set<string> {
    return new Set([...[...this.recorded].map((entry) => entry.system.name), ...this.mentioned]);
  }

  /**
   * A phrase names the system without measuring a delta (`Then.Fact(…).holdsIn`): nothing to watch, but without this a
   * database named by twelve state phrases would pass for unobserved.
   */
  mention(name: string): void {
    this.mentioned.add(name);
  }

  /**
   * Watched always, even by a scenario that does not name them: the blind spot is the scenario that sends an email with
   * no email `Then`. Affordable because a journal is measured by a counter; stateful systems need a query.
   */
  journals(): AnyObservable[] {
    const found = new Set<AnyObservable>();

    for (const entry of this.recorded) {
      if (entry.system.form === 'journal') found.add(entry.system);
    }

    return [...found];
  }

  /** `matches` must be Cucumber's own, or the preparation would diverge from what the run does. */
  systemsFor(
    texts: readonly string[],
    matches: (text: string, pattern: StepPattern) => boolean,
    inherited = false,
  ): AnyObservable[] {
    const found = new Set<AnyObservable>();
    // Watching what a former body will check makes the unconsulted movement a false accusation.
    const watchable = [...this.recorded, ...this.awaited];
    const playing = inherited ? watchable.filter((entry) => !this.withFormerBody.has(stepPatternKey(entry.pattern))) : watchable;

    for (const text of texts) {
      for (const entry of playing) {
        if (matches(text, entry.pattern)) found.add(entry.system);
      }
    }

    return [...found];
  }
}

/**
 * What an element read as it stands shows at the check, read again on each round: a state, neither a change nor its
 * absence, so it goes through no mark. The observation is told it was read, for the replay; what a presence read when
 * it passed is kept for the report, an absence having nothing to show. What the browser keeps is read the same way,
 * and checks no write: its value says nothing of who wrote it, a Given as well as the When.
 */
export function deliveringPresent(
  code: (...args: unknown[]) => unknown,
  system: AnyObservable,
  observation: () => ScenarioObservation,
  repetition: Repetition | undefined,
  keptForTheReport: boolean,
): (...args: unknown[]) => unknown {
  const wrapper = async function (this: unknown, ...args: unknown[]): Promise<unknown> {
    let shown: unknown;
    const once = async (): Promise<unknown> => {
      const kept = isKeptByTheBrowser(system);
      shown = kept ? await system.read() : await system.since(await system.mark());
      observation().noteRead(system, shown, !kept);
      return code.apply(this, [shown, ...args]);
    };
    const passed = await (repetition === undefined ? once() : repetition(once));
    if (keptForTheReport) currentScreenReads.note(system, shown);
    return passed;
  };
  Object.defineProperty(wrapper, 'length', { value: Math.max(code.length - 1, 0) });
  return wrapper;
}

/**
 * Tells the observation that a `.holdsIn` looks at its system each time it runs: the phrase reads
 * it by itself, so no delta goes through the observation — without this, the replay would not
 * know the step looked at the screen.
 */
export function notingRead(
  code: (...args: unknown[]) => unknown,
  system: AnyObservable,
  observation: () => ScenarioObservation,
): (...args: unknown[]) => unknown {
  const wrapper = function (this: unknown, ...args: unknown[]): unknown {
    observation().noteRead(system);
    return code.apply(this, args);
  };
  Object.defineProperty(wrapper, 'length', { value: code.length });
  return wrapper;
}

/** How a phrase is replayed: `retrying` until it passes (`within`), `sustaining` for as long as it must hold (`throughout`). */
export type Repetition = (run: () => Promise<unknown> | unknown) => Promise<unknown>;

/**
 * The callback receives what the `When` group produced, not the system's state, which removes the false positive of an
 * observation made true by a setup step. The delta is asked when the step runs, never frozen at the end of the group,
 * so a `Then` waiting for async work can ask again. Arity is adjusted: Cucumber reads `fn.length`, and the delta does
 * not come from the phrase.
 */
export function deliveringDelta(
  code: (...args: unknown[]) => unknown,
  system: AnyObservable,
  observation: () => ScenarioObservation,
  repetition?: Repetition,
): (...args: unknown[]) => unknown {
  const wrapper = async function (this: unknown, ...args: unknown[]): Promise<unknown> {
    let lastPassingRound: { readonly delivered: unknown; readonly read: EntriesRead } | undefined;
    const once = async (): Promise<unknown> => {
      const delivered = await observation().delta(system);
      const returned = await code.apply(this, [delivered, ...args]);
      // A step that tells nothing of what it read, a plain one for instance, stood on all of it.
      lastPassingRound = { delivered, read: entriesRead.takenFrom(delivered) ?? 'all' };
      return returned;
    };

    // Read again on each round from the same mark: replaying on a frozen delta would always give the same answer.
    const returned = await (repetition === undefined ? once() : repetition(once));
    // The round that passed last is the one the step stands on: under within the one that passed, under throughout the last.
    if (lastPassingRound !== undefined) observation().noteEntriesRead(system, lastPassingRound.delivered, lastPassingRound.read);
    return returned;
  };

  Object.defineProperty(wrapper, 'length', { value: Math.max(code.length - 1, 0) });
  return wrapper;
}
