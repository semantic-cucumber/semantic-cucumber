import { within, type Within } from '@semantic-cucumber/system';
import type { PhraseOf } from '../steps/named-slots';
import type { Legacy } from '../steps/legacy';
import { libraryOutcome } from '../steps/result-check';
import { madeByTheLibrary } from '../steps/semantic-operations/callbacks';
import { refuseNothingObserved } from '../fact-checks/row-match';
import { expectedRefusals, type Notifier } from './access-denied';
import type { OnScreen, ShownCallback } from '../steps/semantic-operations/phrase-chains';
import { Browser, type ActionTarget, type AnyPage } from './pages';
import { assertOnPage } from './page/page-route';
import { attributesOf, isPage } from './page/page-attributes';
import { recordCutSteps, recordRefusal } from './refusal-log';
import { identityOf, type PickledScenario } from '../../vocabulary/scenario-identity';

/** A page reached, or an element shown that the callback reads as the one of `.shown` does. Nothing of a page is read. */
export interface NotifiedBy<Phrase> {
  notifiedBy(page: AnyPage, budget?: Within): Legacy;
  notifiedBy<Element extends OnScreen<unknown>>(element: Element, read: ShownCallback<Element, Phrase>): Legacy;
  notifiedBy<Element extends OnScreen<unknown>>(element: Element, budget: Within, read: ShownCallback<Element, Phrase>): Legacy;
  notifiedBy(element: OnScreen<unknown>, budget?: Within): Legacy;
}

/** The forms a front says no in: each tells the library, while the When plays, where it must stop. */
export interface AccessDeniedChecks<Phrase = string> extends NotifiedBy<Phrase> {
  /** The button, link or locator the When aims at is not on the page: the When stops on it. */
  hides(target: ActionTarget): Legacy;
  /** It is there but disabled: its state is read before the click, which would otherwise wait for it. */
  disables(target: ActionTarget): Legacy;
}

export type ThenAccessDenied = <Phrase extends string | object>(pattern: PhraseOf<Phrase>) => AccessDeniedChecks<Phrase>;

/** A refusal on business grounds: the use case is played to its end, and the screen tells it was refused. */
export type BusinessRefusalChecks<Phrase = string> = NotifiedBy<Phrase>;

export type ThenBusinessRefusal = <Phrase extends string | object>(pattern: PhraseOf<Phrase>) => BusinessRefusalChecks<Phrase>;

type ThenWithFact = Pick<ThenWithChecks, 'Fact' | 'UI'>;

type ReadNotification = (this: unknown, rows: unknown, named: unknown) => unknown;
type Seen = (check: ReadNotification) => ReadNotification;

interface Notification {
  readonly notifier: Notifier;
  readonly budget: Within;
  readonly read: ReadNotification | undefined;
}

/** `(notifier, budget?, read?)`, the budget left out as in `.shown`. */
function notificationOf(notifier: Notifier, second?: Within | ReadNotification, third?: ReadNotification): Notification {
  const read = typeof second === 'function' ? second : third;
  if (read !== undefined && isPage(notifier)) {
    throw new Error('notifiedBy(page) takes no callback, since only the route of the page is checked. Read what the page shows with a Then.Fact.');
  }
  return { notifier, budget: typeof second === 'function' || second === undefined ? NOTIFICATION_BUDGET : second, read };
}

// The library's own check only asks for something shown. A callback of the project stays one the library judges.
function elementCheck(read: ReadNotification | undefined, seen: Seen): ReadNotification {
  if (read === undefined) return madeByTheLibrary(seen((rows) => refuseNothingObserved(rows)));
  return seen(function (this: unknown, rows, named) {
    refuseNothingObserved(rows);
    return read.call(this, rows, named);
  });
}

function notification(Then: ThenWithFact, pattern: string, { notifier, budget, read }: Notification, seen: Seen): Legacy {
  return isPage(notifier)
    ? Then.Fact(pattern).holdsIn(Browser.route, budget, madeByTheLibrary(seen((rows) => assertOnPage(rows, attributesOf(notifier).route))))
    : Then.Fact(pattern).shown(notifier, budget, elementCheck(read, seen));
}

/**
 * `Then.UI.BusinessRefusal`, standing on `Then.Fact` alone: it expects no refusal of access, so the When is never stopped
 * and the run records none, which would count the scenario among the attempts of access refused.
 */
export function attachBusinessRefusal(Then: ThenWithFact): void {
  const businessRefusal = (pattern: string) => ({
    notifiedBy: (notifier: Notifier, second?: Within | ReadNotification, third?: ReadNotification) =>
      notification(Then, pattern, notificationOf(notifier, second, third), (check) => check),
  });
  Object.defineProperty(Then.UI, 'BusinessRefusal', { value: businessRefusal, enumerable: true, configurable: true });
}

type ThenWithChecks = {
  UI: object;
  Fact: (pattern: string) => { holdsIn: (...args: unknown[]) => Legacy; shown: (...args: unknown[]) => Legacy };
  Result: (pattern: string, check: () => unknown) => Legacy;
};

type ScenarioHook = (handler: (parameter: { readonly pickle?: { readonly steps?: readonly { readonly text?: string }[] } }) => void) => void;
type ScenarioEnd = (handler: (parameter: PickledScenario) => Promise<void>) => void;

const NOTIFICATION_BUDGET = within('5s');

/** `Then.UI.AccessDenied`, standing on `Then.Result` and `Then.Fact`; the hook reading what a scenario expects is installed at its first use. */
export function attachAccessDenied(Then: ThenWithChecks, before: ScenarioHook, matches: (text: string, pattern: string) => boolean, after: ScenarioEnd): void {
  let installed = false;
  const expecting = (pattern: string, declare: () => void): void => {
    declare();
    if (installed) return;
    installed = true;
    before((parameter) => expectedRefusals.enter((parameter.pickle?.steps ?? []).flatMap((step) => (step.text === undefined ? [] : [step.text])), matches));
    after(async (parameter) => {
      const refusal = await expectedRefusals.confirmedRefusal();
      if (refusal !== undefined) recordRefusal(identityOf(parameter), refusal);
      const cut = expectedRefusals.cutSteps();
      if (cut.length > 0) recordCutSteps(identityOf(parameter), cut);
    });
  };
  // The notification seen confirms the refusal: the kind is then recorded with the scenario.
  const told: Seen = (check) =>
    async function (this: unknown, rows, named) {
      const checked = await check.call(this, rows, named);
      // A check returned uncalled verified nothing: the step refuses it right after.
      if (typeof checked !== 'function') expectedRefusals.markConfirmed();
      return checked;
    };
  const accessDenied = (pattern: string) => ({
    hides: (target: ActionTarget) => {
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'hides', target }));
      return Then.Result(pattern, libraryOutcome(() => expectedRefusals.confirm()));
    },
    disables: (target: ActionTarget) => {
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'disables', target }));
      return Then.Result(pattern, libraryOutcome(() => expectedRefusals.confirm()));
    },
    notifiedBy: (notifier: Notifier, second?: Within | ReadNotification, third?: ReadNotification) => {
      const described = notificationOf(notifier, second, third);
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'notifiedBy', notifier }));
      return notification(Then, pattern, described, told);
    },
  });
  Object.defineProperty(Then.UI, 'AccessDenied', { value: accessDenied, enumerable: true, configurable: true });
}
