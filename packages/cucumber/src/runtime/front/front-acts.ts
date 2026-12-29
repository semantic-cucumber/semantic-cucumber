import { hasMoved, isChannelNotObserved, optionalBrowserDriver } from '@semantic-cucumber/system/internal';
import type { AnyObservable, Movement } from '../observation/observation';
import { fingerprintOf } from '../observation/sentinel-fingerprints';
import type { UseCasePlay } from '../use-cases/ui-openings';

interface ActGesture {
  readonly play: UseCasePlay | undefined;
  readonly opens: boolean;
}

export interface SortedEffects {
  readonly holes: readonly Movement[];
  readonly others: readonly Movement[];
}

/**
 * What a front scenario's `When` did, gesture by gesture, to judge the effects nobody checked. One play of one use case
 * says, like a call to the back, which effects are its own: what moved after each of its pages opened, whichever of its
 * gestures wrote it, never what a page wrote while it opened. A use case played by its opening alone means its arrival:
 * every effect of the act is its own. Gestures outside a use case, or two plays, say nothing about who wrote what, so
 * their effects are other effects, never holes.
 */
export class FrontActs {
  private acting = false;
  private inBrowser = false;
  private gestures: ActGesture[] = [];
  private journals: readonly AnyObservable[] = [];
  private sentinels: readonly AnyObservable[] = [];
  private arrival: Map<AnyObservable, unknown> | undefined;
  // What the gestures moved on a page the use case then left: the next arrival's marks no longer see it.
  private movedOnLeftPages = new Set<AnyObservable>();
  // A page left without a gesture on it moved by itself: nothing of it is the use case's.
  private gesturedOnThisPage = false;
  // The first step after the act reads the page: one still loading showed none of what its calls bring yet.
  private openedPageLoading = false;
  // A page writes after its calls answered, past the moment the browser says it is there: its marks are taken again
  // once it settled, at the first gesture, or what it wrote while loading would read as written by the gesture.
  private arrivalToMarkAgain = false;

  watch(journals: readonly AnyObservable[], sentinels: readonly AnyObservable[]): void {
    this.journals = journals;
    this.sentinels = sentinels;
    this.gestures = [];
    this.arrival = undefined;
    this.movedOnLeftPages = new Set();
    this.gesturedOnThisPage = false;
    this.arrivalToMarkAgain = false;
    this.acting = false;
    this.inBrowser = false;
    this.openedPageLoading = false;
  }

  enterStep(isAction: boolean): void {
    if (isAction && !this.acting) this.openedPageLoading = false;
    this.acting = isAction;
  }

  /** Whether a When made it: a gesture of a `Given` is no gesture of the act. */
  async gesture(play: UseCasePlay | undefined, opens: boolean): Promise<boolean> {
    this.inBrowser = true;
    if (!this.acting) return false;
    if (opens) await this.leavePage();
    else this.gesturedOnThisPage = true;
    if (opens) this.openedPageLoading = true;
    this.gestures.push({ play, opens });
    return true;
  }

  /** From its first gesture, one of a `Given` included: the application then calls by itself until the scenario ends. */
  playedInBrowser(): boolean {
    return this.inBrowser;
  }

  /** After a use case's page opened: what moves from now on is the use case's gesture, not its arrival. Whether a When opened it. */
  async arrived(): Promise<boolean> {
    if (!this.acting) return false;
    this.arrival = await this.marks();
    this.gesturedOnThisPage = false;
    this.arrivalToMarkAgain = true;
    return true;
  }

  noteThePageAtRest(): void {
    this.openedPageLoading = false;
  }

  leavesAnOpenedPageLoading(): boolean {
    return this.openedPageLoading;
  }

  awaitsTheSettledPage(): boolean {
    return this.arrivalToMarkAgain;
  }

  async pageSettled(): Promise<void> {
    this.arrival = await this.marks();
    this.arrivalToMarkAgain = false;
  }

  private async marks(): Promise<Map<AnyObservable, unknown>> {
    const marks = new Map<AnyObservable, unknown>();
    for (const journal of this.journals) marks.set(journal, await journal.mark());
    for (const sentinel of this.sentinels) {
      const fingerprint = fingerprintOf(sentinel);
      if (fingerprint !== undefined) marks.set(sentinel, await fingerprint());
    }
    return marks;
  }

  /** Whether the effects of the act can be told the use case's: no gesture at all, as on a back, or one play of one use case. */
  attributesEffects(): boolean {
    return this.gestures.length === 0 || this.gesturesOfOneUseCase() !== undefined;
  }

  async sort(silent: readonly Movement[]): Promise<SortedEffects> {
    if (this.gestures.length === 0) return { holes: silent, others: [] };
    const gestures = this.gesturesOfOneUseCase();
    if (gestures === 0) return { holes: silent, others: [] };
    if (gestures === undefined) return { holes: [], others: silent };
    const holes: Movement[] = [];
    const others: Movement[] = [];
    for (const movement of silent) (await this.movedByTheGestures(movement.system) ? holes : others).push(movement);
    return { holes, others };
  }

  private async leavePage(): Promise<void> {
    if (this.arrival === undefined || !this.gesturedOnThisPage) return;
    for (const system of this.arrival.keys()) if (await this.movedSinceArrival(system)) this.movedOnLeftPages.add(system);
  }

  /** The gestures after its openings of the single play of a use case the act made; `undefined` when it made none, or several. */
  private gesturesOfOneUseCase(): number | undefined {
    const plays = new Set(this.gestures.map((gesture) => gesture.play));
    if (plays.size !== 1 || plays.has(undefined) || this.arrival === undefined) return undefined;
    const afterOpening = this.gestures.filter((gesture) => !gesture.opens).length;
    if (afterOpening === 0 && this.gestures.length !== 1) return undefined;
    return afterOpening;
  }

  private async movedByTheGestures(system: AnyObservable): Promise<boolean> {
    return this.movedOnLeftPages.has(system) || this.movedSinceArrival(system);
  }

  // A system not marked at the arrival cannot be cleared of the gesture: it stays a hole.
  private async movedSinceArrival(system: AnyObservable): Promise<boolean> {
    if (!this.arrival?.has(system)) return true;
    const mark = this.arrival.get(system);
    if (this.sentinels.includes(system)) return (await fingerprintOf(system)?.()) !== mark;
    try {
      return hasMoved(await system.since(mark));
    } catch (error) {
      // A channel the scenario could not open cannot be cleared either.
      if (isChannelNotObserved(error)) return true;
      throw error;
    }
  }
}

export const frontActs = new FrontActs();

/** The rest awaited before the first gesture, awaited again before the mark of the act and the last reading: a scenario that never touched the browser pays nothing. */
export async function settleThePlayedPage(): Promise<void> {
  if (frontActs.playedInBrowser()) await optionalBrowserDriver()?.settled();
}
