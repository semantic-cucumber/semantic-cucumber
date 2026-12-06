import { isKeptByTheBrowser } from './kept-by-the-browser';
import { isOnScreen, isScreenChangeChecked } from './screen-occurrences';
import type { AnyObservable } from '../observation/observation';

/**
 * The screen a use case's gesture starts on, when the use case opens its page during a When: the When began before the
 * page was there, so its start mark would count all the page shows as it loads as new, and leave nothing it shows to
 * go. The screen is marked at the first gesture after the opening, apart from the When's start mark. A use case that
 * only opens its page is its arrival: what the page shows as it loads stays its effect, measured from the start of the
 * When. Once a gesture followed, a later gesture or opening keeps the mark, or it would erase what that gesture showed.
 *
 * What the browser keeps follows the same rule: a page writes as it opens (the products seen, a session), and none of
 * it is what the gesture of the use case wrote. It is marked at the arrival, then again once the page settled, at the
 * first gesture: a page writes after its calls answered, past the moment the browser says it is there.
 */
export class OpenedPageScreen {
  private screenChangeChecked = false;
  private pageOpened = false;
  private atTheGesture: Map<AnyObservable, unknown> | undefined;
  private atTheArrival: Map<AnyObservable, unknown> | undefined;
  private gestureFollowedTheArrival = false;
  private gestureMadeBeforeAnOpening = false;
  private marked: ReadonlyMap<AnyObservable, unknown> = new Map();

  /** The systems the scenario's phrases check: the screen is marked at the gesture only for a change of the screen. */
  checkTheScreenOf(named: readonly AnyObservable[]): void {
    this.screenChangeChecked = named.some(isScreenChangeChecked);
  }

  /** A When begins, its systems marked at its start. */
  begin(marked: ReadonlyMap<AnyObservable, unknown>): void {
    this.marked = marked;
    this.pageOpened = false;
    this.atTheGesture = undefined;
    this.atTheArrival = undefined;
    this.gestureFollowedTheArrival = false;
    this.gestureMadeBeforeAnOpening = false;
  }

  async pageOpenedByTheAct(): Promise<void> {
    this.pageOpened = true;
    // Gestures before the opening say nothing of who wrote what: the whole When stays measured.
    if (this.atTheArrival !== undefined || this.gestureMadeBeforeAnOpening) return;
    const kept = new Map<AnyObservable, unknown>();
    for (const system of this.marked.keys()) {
      if (isKeptByTheBrowser(system)) kept.set(system, await system.mark());
    }
    this.atTheArrival = kept;
  }

  async pageSettled(): Promise<void> {
    if (this.atTheArrival === undefined || this.gestureFollowedTheArrival) return;
    for (const system of this.atTheArrival.keys()) this.atTheArrival.set(system, await system.mark());
  }

  /** Whether the next gesture is the first on a page a use case of the When opened, the screen not marked yet. */
  awaitsTheOpenedScreen(): boolean {
    return this.screenChangeChecked && this.pageOpened && this.atTheGesture === undefined;
  }

  async gestureOnTheOpenedPage(): Promise<void> {
    if (this.pageOpened) this.gestureFollowedTheArrival = true;
    else this.gestureMadeBeforeAnOpening = true;
    if (!this.awaitsTheOpenedScreen()) return;
    const screen = new Map<AnyObservable, unknown>();
    for (const system of this.marked.keys()) {
      if (isOnScreen(system)) screen.set(system, await system.mark());
    }
    this.atTheGesture = screen;
  }

  /** The mark a system is measured from: the screen at the gesture, what the browser kept at the arrival, else the start of the When. */
  markOf(system: AnyObservable): unknown {
    if (this.atTheGesture?.has(system) === true) return this.atTheGesture.get(system);
    if (this.gestureFollowedTheArrival && this.atTheArrival?.has(system) === true) return this.atTheArrival.get(system);
    return this.marked.get(system);
  }

  forget(): void {
    this.screenChangeChecked = false;
    this.begin(new Map());
  }
}
