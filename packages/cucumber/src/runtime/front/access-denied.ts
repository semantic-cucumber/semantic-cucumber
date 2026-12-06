import { browserDriver } from '@semantic-cucumber/system/internal';
import { attributesOf } from './page/page-attributes';
import type { Actor } from '../actors/actor';
import { authenticationOf } from '../actors/authentication';
import { routeMatchesPattern } from '../../vocabulary/route-pattern';
import { ACTION_KINDS, elementGiven, Kind, locatorOf, probeOf, type ActionTarget, type AnyPage, type Locator } from './pages';
import { describedTarget } from './elements/target-description';
import { DISABLED_READING } from './elements/dom';

/** How a front says no: a target of a gesture hidden or disabled, or a page or an element that tells it. */
export type ExpectedRefusal =
  | { readonly form: 'hides' | 'disables'; readonly target: ActionTarget }
  | { readonly form: 'notifiedBy'; readonly notifier: AnyPage | object };

/** A refusal as it is kept: a target already resolved to the locator the gestures are compared with. */
type KeptRefusal = { readonly form: 'hides' | 'disables'; readonly target: Locator } | Extract<ExpectedRefusal, { readonly form: 'notifiedBy' }>;

export type RefusalKind = 'unauthenticated' | 'forbidden';

/** Thrown where the When stops on the refusal it expects: the step that caught it passes, and the rest is not played. */
export class RefusalReached extends Error {}

const POLL_MS = 50;
const DEFAULT_WAIT_MS = 5000;

/**
 * What the running scenario's `Then.UI.AccessDenied` expects, read from its steps before the When plays: a hidden
 * target must stop the When on it, before Playwright waits its whole timeout for a button that never comes.
 */
class ExpectedRefusals {
  private readonly declared: { readonly pattern: string; readonly refusal: KeptRefusal }[] = [];
  private expected: KeptRefusal | undefined;
  private reached = false;
  private confirmed = false;
  private actor: Actor | undefined;
  private lastGestureOpened = false;
  // Taken when the refusal comes: a scenario goes on after its Then, and the gestures that follow are not the refused one.
  private met: { readonly actor: Actor; readonly atOpening: boolean } | undefined;

  constructor(private waitMs: number) {}

  declare(pattern: string, refusal: ExpectedRefusal): void {
    if (refusal.form === 'notifiedBy') {
      this.declared.push({ pattern, refusal });
      return;
    }
    if (isReadElement(refusal.target)) throw readElementRefused(pattern, refusal.form);
    this.declared.push({ pattern, refusal: { form: refusal.form, target: locatorOf(refusal.target) } });
  }

  enter(stepTexts: readonly string[], matches: (text: string, pattern: string) => boolean): void {
    this.expected = this.declared.find(({ pattern }) => stepTexts.some((text) => matches(text, pattern)))?.refusal;
    this.reached = false;
    this.confirmed = false;
    this.actor = undefined;
    this.lastGestureOpened = false;
    this.met = undefined;
  }

  isReached(): boolean {
    return this.reached;
  }

  async beforeGesture(actor: Actor, target: Locator | undefined, opens = false): Promise<void> {
    if (this.reached) throw new RefusalReached();
    this.actor = actor;
    this.lastGestureOpened = opens;
    const expected = this.expected;
    if (expected === undefined || expected.form === 'notifiedBy' || target === undefined || !sameTarget(target, expected.target)) return;
    const state = await targetState(target, this.waitMs);
    if ((expected.form === 'hides' && state === 'absent') || (expected.form === 'disables' && state === 'disabled')) this.stop();
  }

  /** A page opened that lands elsewhere is the refusal a guard of the route says, when the scenario expects one told. */
  async afterOpening(page: AnyPage): Promise<void> {
    if (this.expected?.form !== 'notifiedBy') return;
    const landed = new URL(await browserDriver().currentUrl(), 'http://page.invalid').pathname;
    if (!routeMatchesPattern(attributesOf(page).route, landed)) this.stop();
  }

  /** Under a refusal told by the page, a gesture that fails ends the When: the notification judges. */
  swallows(error: unknown): boolean {
    if (error instanceof RefusalReached) return true;
    if (this.expected?.form !== 'notifiedBy') return false;
    this.reached = true;
    this.refusalMet();
    return true;
  }

  confirm(): void {
    const expected = this.expected;
    if (expected === undefined || expected.form === 'notifiedBy') return;
    if (this.reached) {
      this.confirmed = true;
      return;
    }
    throw new Error(`The When went to its end: the refusal expected on ${describedTarget(expected.target)}, ${expected.form === 'hides' ? 'hidden' : 'disabled'}, never came.`);
  }

  /** A refusal the page told, its notification seen by the `Then`. */
  markConfirmed(): void {
    this.confirmed = true;
    this.refusalMet();
  }

  /** The refusal the scenario's `Then` confirmed: its kind told by the identity its actor presented, and whether the opening of a page met it. */
  async confirmedRefusal(): Promise<{ readonly kind: RefusalKind; readonly atOpening?: true } | undefined> {
    if (!this.confirmed || this.met === undefined) return undefined;
    return { kind: await refusalKindOf(this.met.actor), ...(this.met.atOpening ? { atOpening: true as const } : {}) };
  }

  private refusalMet(): void {
    if (this.met === undefined && this.actor !== undefined) this.met = { actor: this.actor, atOpening: this.lastGestureOpened };
  }

  forget(waitMs: number): void {
    this.declared.length = 0;
    this.expected = undefined;
    this.reached = false;
    this.waitMs = waitMs;
  }

  private stop(): never {
    this.reached = true;
    this.refusalMet();
    throw new RefusalReached();
  }
}

export const expectedRefusals = new ExpectedRefusals(DEFAULT_WAIT_MS);

/** For the tests, which must not leak into one another, and need no five-second wait. */
export function forgetRefusals(waitMs = DEFAULT_WAIT_MS): void {
  expectedRefusals.forget(waitMs);
}

/** The body of a When: once the refusal is reached, the steps after it are not played. */
export function stoppingAtRefusal<Args extends unknown[]>(body: (...args: Args) => unknown): (...args: Args) => Promise<unknown> {
  return async (...args) => {
    if (expectedRefusals.isReached()) return undefined;
    try {
      return await body(...args);
    } catch (error) {
      if (expectedRefusals.swallows(error)) return undefined;
      throw error;
    }
  };
}

/** Deduced from the actor, as at the back: one presenting no valid identity is unauthenticated, any other forbidden. */
export async function refusalKindOf(actor: Actor): Promise<RefusalKind> {
  const presented = await authenticationOf(actor).present();
  return presented.authenticated && presented.invalid === undefined ? 'forbidden' : 'unauthenticated';
}

async function targetState(target: Locator, waitMs: number): Promise<'absent' | 'disabled' | 'enabled'> {
  const reading = browserDriver().state(
    probeOf({ kind: Kind.ELEMENT, select: target, data: DISABLED_READING }),
  );
  const deadline = Date.now() + waitMs;
  for (;;) {
    const [state] = (await reading.since(null)) as readonly { disabled?: boolean }[];
    if (state !== undefined) return state.disabled === true ? 'disabled' : 'enabled';
    if (Date.now() >= deadline) return 'absent';
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

function sameTarget(a: Locator, b: Locator): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// A button or a link is acted on, whatever else it reads: only an element a page merely shows is refused.
function isReadElement(target: unknown): boolean {
  const element = elementGiven(target);
  return element !== undefined && !ACTION_KINDS.includes(element.kind);
}

function readElementRefused(pattern: string, form: string): Error {
  return new Error(
    `"${pattern}": ${form} takes a target of a gesture (a UI.components.button, a UI.components.link, a locator of the page). ` +
      'What a page only shows is checked by Then.Fact(…).not.shown(element).',
  );
}
