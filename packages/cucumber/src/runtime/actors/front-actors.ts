import type { BrowserDriver } from '@semantic-cucumber/system/internal';
import { browserDriver } from '@semantic-cucumber/system/internal';
import { browserSessions } from '../front/browser-session';
import { browserLocales } from '../front/browser-locale';
import { noteTheSignIn } from './sign-in-note';
import { screenAccess } from '../front/screen-access';
import { declaredGestures, gestureToAnswer, gestureToDisclose, gesturesToChoose, missingTab, type PortGesture } from '../front/element-gestures';
import { elementOf, Kind, locatorOf, probeOf, isLocator, type Actionable, type Locator, type Selector } from '../front/pages';
import type { ChoiceHandle, DialogHandle, DisclosureHandle } from '../front/elements/dom';
import { pathToOpen, type OpenParams, type RoutedPage } from '../front/page/route-params';
import { uiOpenings } from '../use-cases/ui-openings';
import { pageLoading } from '../front/browser-spans';
import { expectedRefusals } from '../front/access-denied';
import { frontActs } from '../front/front-acts';
import { currentObservation } from '../observation/current-observation';
import { awaitChosenRow } from '../front/elements/list-rows';
import { dropdownChoicesOf, choicesAreSettled, refusedChoice, selectAt, type DropdownChoices, type ManyChoices } from '../front/elements/choice/dropdown';
import { choiceAmong } from '../front/elements/choice/choice-option';
import { missingRadio, radioChoicesOf, type RadioChoices } from '../front/elements/radio-group';
import { boxGesture, boxGestureNamed } from '../front/elements/checkbox';
import { awaitAfterTheClick, awaitBox, boxState, radioChecked, type ReadOnce } from './hidden-controls';
import { awaitSingleTarget, readUntil, SETTLING } from './screen-readings';
import { describedTarget } from '../front/elements/target-description';
import { gestureClock } from './gesture-clock';
import { Actor, AnonymousActor, anonymousDerived, type Credentials } from './actor';
import type { ActorConstructor } from './actor-registry';
import { ANONYMOUS, recordAct } from './authentication';
import { actorsModuleOf } from '../../support/module-specifier';

/** As long as a gesture waits for its target — Playwright's default action timeout is of that order. */
const TRIGGER_WAIT_MS = 5000;

/**
 * A person using the application through its screens. The gestures are protected: `authenticate()` makes them, and only
 * a step of gestures or the exec of a screen use case gives them to the project (`UIActor`).
 */
export class FrontHumanActor extends Actor {
  /**
   * Goes to a path of the application. For a declared page, prefer `open`.
   *
   * UI gestures are universal, so the library provides them and the corpus never declares them; they cross
   * no use case. The browser driver resolves lazily at the gesture; actionability and locating stay in the driver:
   * it is given a semantic `Locator`, data, never a CSS selector.
   */
  protected async navigate(path: string): Promise<void> {
    await this.goTo(path);
    await this.arrived();
  }

  /** Opens a declared page on its route: `open(OrderPage, { orderId }, { query: { tab } })` opens `/orders/:orderId?tab=…`. */
  protected async open<R extends string>(page: RoutedPage<R>, ...params: NoInfer<OpenParams<R>>): Promise<void> {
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

  /** Clicks an element. */
  protected async click(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`click ${describedTarget(locator)}`, locator, (driver) => driver.click(locator));
  }

  /** Writes the value in a field. */
  protected async fill(target: Actionable, value: string): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`fill ${describedTarget(locator)}`, locator, (driver) => driver.fill(locator, value));
  }

  /** No target: the key acts on the focused element, given by `focus` or by a previous `fill`/`click`. */
  protected async press(key: string): Promise<void> {
    return this.played(`press ${key}`, undefined, (driver) => driver.press(key));
  }

  /** Idempotent. A box a page declares and hides is ticked through a label that shows, or what it declares the user clicks. */
  protected async check(target: Actionable): Promise<void> {
    return this.toggle(target, true);
  }

  /** Idempotent, as `check`. */
  protected async uncheck(target: Actionable): Promise<void> {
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

  /** Moves the pointer over an element, to show a tooltip for instance. */
  protected async hover(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`hover ${describedTarget(locator)}`, locator, (driver) => driver.hover(locator));
  }

  /** Gives focus without clicking, for the key presses that follow: a test that checks the tab order presses Tab instead. */
  protected async focus(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`focus ${describedTarget(locator)}`, locator, (driver) => driver.focus(locator));
  }

  /** Waits for a target to be shown, doing nothing to it: the sign the application is ready, when the next target shows before. */
  protected async waitFor(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`wait for ${describedTarget(locator)}`, locator, (driver) => driver.waitFor(locator));
  }

  /** Empties a field. */
  protected async clear(target: Actionable): Promise<void> {
    const locator = locatorOf(target);
    return this.played(`clear ${describedTarget(locator)}`, locator, (driver) => driver.clear(locator));
  }

  /** Drags the first element and drops it on the second. */
  protected async dragTo(source: Actionable, destination: Actionable): Promise<void> {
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
   * `radioGroup`): a tab or an entry by its name, a radio or an option by its value, else by its label. A dropdown
   * declared `multiple` is given a list, and its selection becomes exactly that list. A locator (`UI.by.*`) names a
   * native `<select>` alone, given one choice or several as it takes.
   */
  protected async choose(element: ChoiceHandle & ManyChoices, options: readonly string[]): Promise<void>;
  protected async choose(element: ChoiceHandle & { readonly multiple?: never }, option: string): Promise<void>;
  protected async choose(select: Locator, option: string | readonly string[]): Promise<void>;
  protected async choose(element: ChoiceHandle | Locator, option: string | readonly string[]): Promise<void> {
    if (isLocator(element)) return this.chooseInDropdown(selectAt(element), option);
    const chosen = pageElement(element, 'choose');
    if (chosen.kind === Kind.DROPDOWN) return this.chooseInDropdown(dropdownChoicesOf(chosen), option);
    // Only a dropdown is given a list.
    return this.chooseOne(chosen, option as string);
  }

  private async chooseInDropdown(element: Selector, choice: string | readonly string[]): Promise<void> {
    // Told before the list is read: an expected refusal stops here, where the reading would fail on a list it hides.
    const driver = await this.inBrowser(element.select as Locator);
    await this.awaitOneShown(element);
    const reading = driver.state(probeOf(element));
    // Options often arrive with an answer of the application: they are waited for as long as a gesture waits.
    const pace = { ...SETTLING, waitMs: driver.gestureTimeout ?? SETTLING.waitMs };
    const read = async () => ((await reading.since(null)) as readonly (DropdownChoices | undefined)[])[0];
    const refused = refusedChoice(choice, await readUntil(read, (choices) => choicesAreSettled(choice, choices), pace));
    if (refused !== undefined) throw refused;
    for (const gesture of gesturesToChoose(element, choice)) await this.perform(gesture);
  }

  private async chooseOne(chosen: Selector, option: string): Promise<void> {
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
    const reached = (choices: RadioChoices) => element.gestures?.chooseWith !== undefined || !('hidden' in (choiceAmong(choices.options, option)?.reach ?? { self: true }));
    const choices = await readUntil(read, (read) => missingRadio(option, read.options) === undefined && reached(read));
    const missing = missingRadio(option, choices.options);
    if (missing !== undefined) throw missing;
    return choices;
  }

  // The bar reads its tabs: a missing one says what is there, where a click would wait in silence.
  private async awaitTab(element: Selector, option: string): Promise<void> {
    const reading = (await this.inBrowser()).state(probeOf(element));
    const readLabels = async () => ((await reading.since(null)) as readonly { label?: string }[]).map((row) => row.label);
    const missing = missingTab(option, await readUntil(readLabels, (labels) => missingTab(option, labels) === undefined));
    if (missing !== undefined) throw missing;
  }

  /** Clicks the confirm action a dialog declares (`UI.components.dialog(…, { confirm })`). */
  protected async confirm(dialog: DialogHandle): Promise<void> {
    return this.perform(gestureToAnswer(pageElement(dialog, 'confirm'), 'confirm'));
  }

  /** Clicks the dismiss action a dialog declares (`UI.components.dialog(…, { dismiss })`). */
  protected async dismiss(dialog: DialogHandle): Promise<void> {
    return this.perform(gestureToAnswer(pageElement(dialog, 'dismiss'), 'dismiss'));
  }

  /** Opens a disclosure (`UI.components.disclosure`): a click on its trigger, unless it is open already. */
  protected async expand(disclosure: DisclosureHandle): Promise<void> {
    return this.disclose(disclosure, true);
  }

  /** Closes a disclosure: a click on its trigger, unless it is closed already. */
  protected async collapse(disclosure: DisclosureHandle): Promise<void> {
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

  private async selectInList(locator: Locator, option: string | readonly string[]): Promise<void> {
    const chosen = [option].flat().map((each) => `"${each}"`).join(', ') || 'nothing';
    return this.played(`select ${chosen} in ${describedTarget(locator)}`, locator, (driver) => driver.select(locator, option));
  }

  private async perform(gesture: PortGesture): Promise<void> {
    if (gesture.verb === 'select') return this.selectInList(gesture.target, gesture.option);
    if (gesture.verb === 'click' && gesture.actsOn !== undefined) return this.clickActingOn(gesture.target, gesture.actsOn);
    return gesture.verb === 'check' ? this.check(gesture.target) : this.click(gesture.target);
  }

  // The browser is shared by the whole scenario, so each gesture sets its actor's locale and session first.
  private async inBrowser(target?: Locator, opens = false): Promise<BrowserDriver> {
    uiOpenings.refuseBeforeOpening(this);
    const signingIn = browserSessions.signingIn();
    if (!signingIn) await expectedRefusals.beforeGesture(this, target, opens);
    const gesture = !signingIn && (await frontActs.gesture(uiOpenings.playOf(this), opens)) && !opens;
    await browserLocales.follow(this);
    const presented = await browserSessions.prepare(this);
    if (presented !== undefined) {
      recordAct(this, presented);
      await screenAccess.gesture(this, presented);
    }
    const driver = browserDriver();
    if (gesture) {
      const firstOnItsPage = frontActs.awaitsTheSettledPage();
      if (firstOnItsPage || currentObservation.openedPage.awaitsTheOpenedScreen()) {
        await driver.settled();
        frontActs.noteThePageAtRest();
      }
      if (firstOnItsPage) {
        await frontActs.pageSettled();
        await currentObservation.openedPage.pageSettled();
      }
      await currentObservation.openedPage.gestureOnTheOpenedPage();
    }
    await awaitChosenRow(driver, target);
    return driver;
  }
}

/** The signed-out visitor of a front, with no credentials by construction and no class extending it. */
export class FrontAnonymousActor extends FrontHumanActor {
  /** @internal */
  readonly [ANONYMOUS] = true;

  constructor(name: string, type: string) {
    super(name, type);
    if (new.target !== FrontAnonymousActor) throw anonymousDerived(new.target.name);
  }

  protected override credentials(): Credentials {
    return {};
  }
}

const ANONYMOUS_CLASSES: readonly ActorConstructor<Actor>[] = [AnonymousActor, FrontAnonymousActor];

export function extendsAnAnonymousActor(Class: ActorConstructor<Actor>): boolean {
  return ANONYMOUS_CLASSES.some((anonymous) => Class.prototype instanceof anonymous);
}

export function refuseBackActorsOnAFront(actors: Readonly<Record<string, ActorConstructor<Actor>>>): void {
  for (const [name, Class] of Object.entries(actors)) {
    if (Class === FrontHumanActor || Class.prototype instanceof FrontHumanActor) continue;
    throw new Error(
      `Actor "${name}" (${Class.name}) comes from the actors of a back, and initSemantics({ infra }) builds a front. ` +
        `Import them from the entry of the front: import { Actors } from '${actorsModuleOf('front')}';`,
    );
  }
}

function pageElement(handle: unknown, gesture: string): Selector {
  const element = elementOf(handle);
  if (element === undefined) {
    throw new Error(`${gesture} expects an element declared on a page (e.g. CatalogPage.category), not a locator.`);
  }
  return element;
}
