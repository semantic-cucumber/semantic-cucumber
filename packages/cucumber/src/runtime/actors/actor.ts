import { type BrowserDriver, type SessionCookie } from '@semantic-cucumber/system';
import { browserDriver } from '@semantic-cucumber/system/internal';
import {
  type HttpTriggers,
  type InputOf,
  type ResultOfTriggers,
  type UiTriggers,
  type UseCase,
  type UseCaseOfTriggers,
} from '../use-cases/use-case';
import { ANONYMOUS, authenticationOf, recordAct } from './authentication';
import { performedBy } from './performed-acts';
import { browserSessions } from '../front/browser-session';
import { noteTheSignIn } from './sign-in-note';
import { screenAccess } from '../front/screen-access';
import { scopeLedger } from '../fact-checks/scope';
import { executionLog } from '../observation/execution-log';
import { requestAnswered } from '../systems/request-answers';
import { currentScenarioTraceId } from '../../model/scenario-trace';
import { declaredGestures, gestureToAnswer, gestureToDisclose, gesturesToChoose, missingTab, type PortGesture } from '../front/element-gestures';
import { elementOf, Kind, locatorOf, probeOf, type Actionable, type Locator, type Selector } from '../front/pages';
import { pathToOpen, type OpenParams, type RoutedPage } from '../front/page/route-params';
import { uiOpenings } from '../use-cases/ui-openings';
import { pageLoading } from '../front/browser-spans';
import { expectedRefusals } from '../front/access-denied';
import { frontActs } from '../front/front-acts';
import { currentObservation } from '../observation/current-observation';
import { awaitChosenRow } from '../front/elements/list-rows';
import { missingRadio, radioChoicesOf, radioChosenBy, type RadioChoices } from '../front/elements/radio-group';
import { boxGesture, boxGestureNamed } from '../front/elements/checkbox';
import { awaitAfterTheClick, awaitBox, boxState, radioChecked, type ReadOnce } from './hidden-controls';
import { awaitSingleTarget, readUntil, SETTLING } from './screen-readings';
import { describedTarget } from '../front/elements/target-description';
import { gestureClock } from './gesture-clock';

/** What an actor presents to authenticate, applied by the library when it acts; the scheme stays the actor's. */
export interface Credentials {
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: string;
  /** A value is set on the application's address; a whole cookie keeps its domain, path and attributes. */
  readonly cookies?: Readonly<Record<string, string | SessionCookie>>;
  /** `localStorage`, for a front that keeps its token there rather than in a cookie. */
  readonly storage?: Readonly<Record<string, string>>;
  /** Where MSAL and oidc-client-ts keep their tokens by default. */
  readonly sessionStorage?: Readonly<Record<string, string>>;
}

/** As long as a gesture waits for its target — Playwright's default action timeout is of that order. */
const TRIGGER_WAIT_MS = 5000;

/**
 * A class rather than a bag of properties: the actor's state (token, access level) is an instance field a step can
 * change without overwriting its identity. What a subclass carries is test runtime, never read by the library.
 */
export class Actor {
  /** As the phrase designates it: "Alice" when named, "customer" otherwise. */
  readonly name: string;

  readonly type: string;

  /**
   * Never read by the library (the report reads the `ActorHasRoles` label); the corpus uses it, typically to forge a
   * token. A subclass with a permanent role declares it (`roles = ['customer']`).
   */
  roles: string[] = [];

  constructor(name: string, type: string) {
    this.name = name;
    this.type = type;
  }

  get unnamed(): boolean {
    return this.name === this.type;
  }

  /**
   * Called by `Given.ActorHasRoles`. Overridable and async: an actor whose role an API holds overrides it to mock that
   * system (the counterpart of `ActorProperty.establish`); the mock joins the per-scenario reset.
   */
  hasRoles(roles: readonly string[]): void | Promise<void> {
    this.roles = [...roles];
  }

  credentials(): Credentials {
    return {};
  }

  /**
   * The scopes this actor has by its identity — the orders a customer placed. Empty by
   * default; a scope the scenario makes vary is granted by `Given.ActorHasAccessToScope` instead.
   */
  scopes(): readonly string[] {
    return [];
  }

  /**
   * A sign-in through the application (login form gestures, a `/token` call). Called on the actor's first act,
   * after every `Given`. In a browser it may return nothing: the library captures the session it set.
   */
  authenticate?(): Promise<Credentials | void>;

  /**
   * Not overridable (`ActorTypeRegistry.define` refuses it): written wrong, a "signed out" test would pass with a
   * session still there.
   */
  signOut(): void {
    authenticationOf(this).signOut();
  }

  /**
   * The actor acts, never the entity: `customer.performs(complete, { order })`, not `c1.complete()`, which would lose the
   * relation the actor × behaviour matrix rests on.
   */
  async performs<I, R>(this: Actor, useCase: UseCase<I, R>, ...input: NoInfer<InputOf<I>>): Promise<R> {
    let result: R;
    try {
      result = await useCase.run(this, input[0] as I);
    } catch (error) {
      // An act that throws still targeted its resources.
      scopeLedger.recordPerformedBy(this);
      performedBy(this).recordEndedWithoutResult(useCase);
      throw error;
    }
    const status = statusOf(result);
    scopeLedger.recordPerformedBy(this, status, useCase.emptyResponseOf(result));
    recordAnswer(useCase.description, status, result);
    performedBy(this).record(useCase, result);

    return result;
  }

  /**
   * UI gestures are universal, so the library provides them and the corpus never declares them; they cross
   * no use case. The browser driver resolves lazily at the gesture; actionability and locating stay in the driver
   *: the driver is given a semantic `Locator`, data, never a CSS selector.
   */
  async navigate(path: string): Promise<void> {
    await this.goTo(path);
    await this.arrived();
  }

  /** Opens a declared page on its route: `open(OrderPage, { orderId }, { query: { tab } })` opens `/orders/:orderId?tab=…`. */
  async open<R extends string>(page: RoutedPage<R>, ...params: NoInfer<OpenParams<R>>): Promise<void> {
    await pageLoading.during(async () => {
      await this.goTo(pathToOpen(page, params[0], params[1]));
      if (!browserSessions.signingIn()) await expectedRefusals.afterOpening(page);
    });
    await this.arrived();
  }

  private async goTo(path: string): Promise<void> {
    uiOpenings.markOpened(this);
    return pageLoading.during(() => this.played(`navigate to ${path}`, undefined, (driver) => driver.navigate(path), { opens: true }));
  }

  private async arrived(): Promise<void> {
    if (browserSessions.signingIn() || uiOpenings.useCaseOf(this) === undefined) return;
    if (await frontActs.arrived()) await currentObservation.openedPage.pageOpenedByTheAct();
  }

  async click(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`click ${describedTarget(locator)}`, locator, (driver) => driver.click(locator));
  }

  async fill(target: Actionable, value: string): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`fill ${describedTarget(locator)}`, locator, (driver) => driver.fill(locator, value));
  }

  async select(target: Actionable, option: string): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`select "${option}" in ${describedTarget(locator)}`, locator, (driver) => driver.select(locator, option));
  }

  /** No target: the key acts on the focused element, given by `focus` or by a previous `fill`/`click`. */
  async press(key: string): Promise<void> {
    return this.played(`press ${key}`, undefined, (driver) => driver.press(key));
  }

  /** Idempotent. A box a page declares and hides is ticked through a label that shows, or what it declares the user clicks. */
  async check(target: Actionable): Promise<void> {
    return this.toggle(target, true);
  }

  /** Idempotent, as `check`. */
  async uncheck(target: Actionable): Promise<void> {
    return this.toggle(target, false);
  }

  private async toggle(target: Actionable, want: boolean): Promise<void> {
    const locator = locatorOf(target);
    const box = elementOf(target);
    if (box?.kind === Kind.CHECKBOX) await this.awaitOneShown(box);
    const state = box?.kind === Kind.CHECKBOX ? await awaitBox(this.readOnce, box) : undefined;
    const gesture = box === undefined || state === undefined ? { verb: want ? ('check' as const) : ('uncheck' as const), target: locator } : boxGesture(locator, state, want, declaredGestures(box));
    if (gesture === undefined) return;
    if (gesture.verb !== 'click') return this.played(`${gesture.verb} ${describedTarget(locator)}`, locator, (driver) => (want ? driver.check(locator) : driver.uncheck(locator)));
    await this.clickActingOn(gesture.target, gesture.actsOn);
    const named = boxGestureNamed(want, state!, declaredGestures(box!));
    await awaitAfterTheClick(gesture.target, async () => (await boxState(this.readOnce, box!))?.checked === want, named, `did not ${want ? 'check' : 'uncheck'} the box`);
  }

  // A gesture that does nothing when the state is already the one asked reads it first: read on the first of several
  // elements, it would skip or play the gesture by chance.
  private async awaitOneShown(element: Selector): Promise<void> {
    await awaitSingleTarget(await this.inBrowser(), locatorOf(element));
  }

  private readonly readOnce: ReadOnce = async <T>(selector: Selector): Promise<T | undefined> => {
    const [first] = (await (await this.inBrowser()).state(probeOf(selector)).since(null)) as readonly (T | undefined)[];
    return first;
  };

  private async clickActingOn(target: Locator, actsOn: Locator): Promise<void> {
    return this.played(`click ${describedTarget(target)}`, actsOn, (driver) => driver.click(target, { actsOn }), { acting: [target] });
  }

  async hover(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`hover ${describedTarget(locator)}`, locator, (driver) => driver.hover(locator));
  }

  /** Gives focus without clicking, for the key presses that follow: a test that checks the tab order presses Tab instead. */
  async focus(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`focus ${describedTarget(locator)}`, locator, (driver) => driver.focus(locator));
  }

  /** Waits for a target to be shown, doing nothing to it: the sign the application is ready, when the next target shows before. */
  async waitFor(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`wait for ${describedTarget(locator)}`, locator, (driver) => driver.waitFor(locator));
  }

  async clear(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`clear ${describedTarget(locator)}`, locator, (driver) => driver.clear(locator));
  }

  async dragTo(source: Actionable, destination: Actionable): Promise<void> {
    const [from, to] = [locatorOf(source), locatorOf(destination)];
    return this.played(`drag ${describedTarget(from)} to ${describedTarget(to)}`, from, (driver) => driver.dragTo(from, to), { acting: [from, to] });
  }

  // The step is paced by its gestures: each one, as it begins and as it ends, tells it the When is still going.
  // `acting` names what the gesture acts on, each to be found once on screen: the box a label checks is not what is
  // clicked, and a drag has two ends.
  private async played<T>(
    gesture: string,
    target: Locator | undefined,
    play: (driver: BrowserDriver) => Promise<T>,
    { opens = false, acting = target === undefined ? [] : [target] }: { readonly opens?: boolean; readonly acting?: readonly Locator[] } = {},
  ): Promise<T> {
    gestureClock.touch(gesture);
    const signInsBefore = browserSessions.signInsBegun();
    try {
      const driver = await this.inBrowser(target, opens);
      for (const locator of acting) await awaitSingleTarget(driver, locator);
      // Only the navigation itself: what fails inside the sign-in it started is that sign-in's own error.
      return await play(driver).catch((error: unknown) => {
        if (opens && (browserSessions.signingIn() || browserSessions.signInsBegun() > signInsBefore)) noteTheSignIn(error);
        throw error;
      });
    } finally {
      gestureClock.touch(gesture);
    }
  }

  /**
   * Picks a choice in a dropdown, a tab bar, a menu or a radio group of a page (`UI.components.dropdown`, `tabs`, `menu`,
   * `radioGroup`): a tab or an entry by its name, a radio by its value, else by its name.
   */
  async choose(element: unknown, option: string): Promise<void> {
    const chosen = pageElement(element, 'choose');
    if (chosen.kind === Kind.TABS) await this.awaitTab(chosen, option);
    if (chosen.kind === Kind.RADIOGROUP) await this.awaitOneShown(chosen);
    const radios = chosen.kind === Kind.RADIOGROUP ? await this.awaitRadio(chosen, option) : undefined;
    const gestures = gesturesToChoose(chosen, option, radios);
    for (const gesture of gestures) await this.perform(gesture);
    const [elsewhere] = gestures.filter((gesture) => gesture.verb === 'click' && gesture.actsOn !== undefined);
    if (radios === undefined || elsewhere === undefined) return;
    await awaitAfterTheClick(elsewhere.target, () => radioChecked(this.readOnce, chosen, option), `choose "${option}"`, `did not choose the radio "${option}"`);
  }

  // A group reads its radios: the value asked is matched there, which no locator can say, and a missing one says what is there.
  private async awaitRadio(element: Selector, option: string): Promise<RadioChoices> {
    const reading = (await this.inBrowser()).state(probeOf(radioChoicesOf(element)));
    const read = async () => ((await reading.since(null)) as readonly (RadioChoices | undefined)[])[0] ?? { disabled: false, options: [] };
    // A radio opening with its section, or behind a spinner, has no box for a moment: its reach is read again.
    const reached = (choices: RadioChoices) => element.gestures?.chooseWith !== undefined || !('hidden' in (radioChosenBy(choices.options, option)?.reach ?? { self: true }));
    const choices = await readUntil(read, (read) => missingRadio(option, read.options) === undefined && reached(read));
    const missing = missingRadio(option, choices.options);
    if (missing !== undefined) throw missing;
    return choices;
  }

  // The bar reads its tabs: a missing one says what is there, where a click would wait in silence.
  private async awaitTab(element: Selector, option: string): Promise<void> {
    const reading = (await this.inBrowser()).state(probeOf(element));
    const missingOf = (rows: readonly { name?: string }[]) => missingTab(option, rows.map((row) => row.name ?? ''));
    const missing = missingOf(await readUntil(async () => (await reading.since(null)) as readonly { name?: string }[], (rows) => missingOf(rows) === undefined));
    if (missing !== undefined) throw missing;
  }

  /** Clicks the confirm action a dialog declares (`UI.components.dialog(…, { confirm })`). */
  async confirm(dialog: unknown): Promise<void> {
    return this.perform(gestureToAnswer(pageElement(dialog, 'confirm'), 'confirm'));
  }

  /** Clicks the dismiss action a dialog declares (`UI.components.dialog(…, { dismiss })`). */
  async dismiss(dialog: unknown): Promise<void> {
    return this.perform(gestureToAnswer(pageElement(dialog, 'dismiss'), 'dismiss'));
  }

  /** Opens a disclosure (`UI.components.disclosure`): a click on its trigger, unless it is open already. */
  async expand(disclosure: unknown): Promise<void> {
    return this.disclose(disclosure, true);
  }

  /** Closes a disclosure: a click on its trigger, unless it is closed already. */
  async collapse(disclosure: unknown): Promise<void> {
    return this.disclose(disclosure, false);
  }

  private async disclose(handle: unknown, expand: boolean): Promise<void> {
    const element = pageElement(handle, expand ? 'expand' : 'collapse');
    await this.awaitOneShown(element);
    const gesture = gestureToDisclose(element, expand, await this.expandedState(element));
    if (gesture !== undefined) await this.perform(gesture);
  }

  // A click waits for its target; a reading does not: the trigger may not be rendered yet.
  private async expandedState(element: Selector): Promise<boolean | null | undefined> {
    const reading = (await this.inBrowser()).state(probeOf(element));
    const [state] = await readUntil(() => reading.since(null), ([read]) => read !== undefined, { waitMs: TRIGGER_WAIT_MS, pollMs: SETTLING.pollMs });
    return (state as { expanded?: boolean | null } | undefined)?.expanded;
  }


  private async perform(gesture: PortGesture): Promise<void> {
    if (gesture.verb === 'select') return this.select(gesture.target, gesture.option);
    if (gesture.verb === 'click' && gesture.actsOn !== undefined) return this.clickActingOn(gesture.target, gesture.actsOn);
    return gesture.verb === 'check' ? this.check(gesture.target) : this.click(gesture.target);
  }

  // The browser is shared by the whole scenario, so each gesture sets its actor's session first.
  private async inBrowser(target?: Locator, opens = false): Promise<BrowserDriver> {
    uiOpenings.refuseBeforeOpening(this);
    const signingIn = browserSessions.signingIn();
    if (!signingIn) await expectedRefusals.beforeGesture(this, target, opens);
    const gesture = !signingIn && (await frontActs.gesture(uiOpenings.playOf(this), opens)) && !opens;
    const presented = await browserSessions.prepare(this);
    if (presented !== undefined) {
      recordAct(this, presented);
      await screenAccess.gesture(this, presented);
    }
    const driver = browserDriver();
    if (gesture) {
      const firstOnItsPage = frontActs.awaitsTheSettledPage();
      if (firstOnItsPage || currentObservation.openedPage.awaitsTheOpenedScreen()) await driver.settled();
      if (firstOnItsPage) {
        await frontActs.pageSettled();
        await currentObservation.openedPage.pageSettled();
      }
      await currentObservation.openedPage.gestureOnTheOpenedPage();
    }
    await awaitChosenRow(driver, target);
    return driver;
  }

  /** What the last time this use case was played returned: data to prepare what follows, a `Then.Result` checking it. */
  resultOf<T extends HttpTriggers | UiTriggers>(this: Actor, useCase: UseCaseOfTriggers<T>): ResultOfTriggers<T>;
  resultOf<I, R>(this: Actor, useCase: UseCase<I, R>): R;
  resultOf(this: Actor, useCase: UseCase<never, unknown>): unknown {
    return performedBy(this).lastAmong([useCase]).result;
  }
}

/**
 * A person using the application. `Actor` stays internal: the project extends only `HumanActor` or `SystemActor`, which
 * forces each actor to declare its nature, shown apart in the report.
 */
export class HumanActor extends Actor {}

/**
 * A signed-out user, without credentials by construction. Not extensible: a subclass could give it
 * credentials.
 * Declared under the corpus's own name: `{ visitor: Actors.Anonymous }`.
 */
export class AnonymousActor extends HumanActor {
  readonly [ANONYMOUS] = true;

  constructor(name: string, type: string) {
    super(name, type);
    if (new.target !== AnonymousActor) throw anonymousDerived(new.target.name);
  }

  override credentials(): Credentials {
    return {};
  }
}

/** A machine calling the API; the generic fallback when none of the triggers below applies. */
export class SystemActor extends Actor {}

/** Triggered by a clock: a cron, a scheduled task. */
export class CronActor extends SystemActor {}

/** Triggered by a message from a broker or a stream. */
export class ConsumerActor extends SystemActor {}

/** Triggered by an incoming HTTP callback from a third party. */
export class WebhookActor extends SystemActor {}

/** Another system calling directly, within a request, neither on a clock nor on an event. */
export class ServiceActor extends SystemActor {}

export function anonymousDerived(className: string): Error {
  return new Error(
    `${className} extends Actors.Anonymous, which cannot be extended: an anonymous actor has ` +
      'no credentials by construction. Declare it as is — { visitor: Actors.Anonymous } — ' +
      'or extend Actors.Human for a user who signs in.',
  );
}

function pageElement(handle: unknown, gesture: string): Selector {
  const element = elementOf(handle);
  if (element === undefined) {
    throw new Error(`${gesture} expects an element declared on a page (e.g. CatalogPage.category), not a locator.`);
  }
  return element;
}

function recordAnswer(useCase: string, status: number | undefined, result: unknown): void {
  const traceId = currentScenarioTraceId();
  if (traceId === undefined || status === undefined) return;
  const request = requestAnswered(traceId, result);
  executionLog.recordAnsweredAct(traceId, { useCase, status, ...(request === undefined ? {} : { request }) });
}

/** The status of an HTTP act's `{ status, headers, body }`; nothing for any other result. */
function statusOf(result: unknown): number | undefined {
  const status = (result as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : undefined;
}
