import { within, type Within } from '@semantic-cucumber/system';
import type { Legacy } from '../steps/legacy';
import { libraryOutcome } from '../steps/result-check';
import { madeByTheLibrary } from '../steps/semantic-operations/callbacks';
import { refuseNothingObserved } from '../fact-checks/row-match';
import { expectedRefusals } from './access-denied';
import { Browser, type ActionTarget, type AnyPage } from './pages';
import { assertOnPage } from './page/page-route';
import { attributesOf, isPage } from './page/page-attributes';
import { recordRefusal } from './refusal-log';
import { identityOf, type PickledScenario } from '../../vocabulary/scenario-identity';

/** The forms a front says no in: each tells the library, while the When plays, where it must stop. */
export interface AccessDeniedChecks {
  /** The button, link or locator the When aims at is not on the page: the When stops on it. */
  hides(target: ActionTarget): Legacy;
  /** It is there but disabled: its state is read before the click, which would otherwise wait for it. */
  disables(target: ActionTarget): Legacy;
  /** A page reached or an element shown says it: the When may stop early, the notification judges. */
  notifiedBy(notifier: AnyPage | object, budget?: Within): Legacy;
}

export type ThenAccessDenied = (pattern: string) => AccessDeniedChecks;

/** A refusal on business grounds: the use case is played to its end, and the screen tells it was refused. */
export interface BusinessRefusalChecks {
  /** A page reached or an element shown says it. */
  notifiedBy(notifier: AnyPage | object, budget?: Within): Legacy;
}

export type ThenBusinessRefusal = (pattern: string) => BusinessRefusalChecks;

type ThenWithFact = Pick<ThenWithChecks, 'Fact' | 'UI'>;
type RowsCheck = (rows: unknown) => unknown;

function notification(Then: ThenWithFact, pattern: string, notifier: AnyPage | object, budget: Within, seen: (check: RowsCheck) => RowsCheck): Legacy {
  return isPage(notifier)
    ? Then.Fact(pattern).holdsIn(Browser.route, budget, madeByTheLibrary(seen((rows) => assertOnPage(rows, attributesOf(notifier).route))))
    : Then.Fact(pattern).shown(notifier, budget, madeByTheLibrary(seen((rows) => refuseNothingObserved(rows))));
}

/**
 * `Then.UI.BusinessRefusal`, standing on `Then.Fact` alone: it expects no refusal of access, so the When is never stopped
 * and the run records none, which would count the scenario among the attempts of access refused.
 */
export function attachBusinessRefusal(Then: ThenWithFact): void {
  const businessRefusal: ThenBusinessRefusal = (pattern) => ({
    notifiedBy: (notifier, budget = NOTIFICATION_BUDGET) => notification(Then, pattern, notifier, budget, (check) => check),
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
    });
  };
  // The notification seen confirms the refusal: the kind is then recorded with the scenario.
  const told = (check: RowsCheck) => async (rows: unknown) => {
    await check(rows);
    expectedRefusals.markConfirmed();
  };
  const accessDenied: ThenAccessDenied = (pattern) => ({
    hides: (target) => {
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'hides', target }));
      return Then.Result(pattern, libraryOutcome(() => expectedRefusals.confirm()));
    },
    disables: (target) => {
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'disables', target }));
      return Then.Result(pattern, libraryOutcome(() => expectedRefusals.confirm()));
    },
    notifiedBy: (notifier, budget = NOTIFICATION_BUDGET) => {
      expecting(pattern, () => expectedRefusals.declare(pattern, { form: 'notifiedBy', notifier }));
      return notification(Then, pattern, notifier, budget, told);
    },
  });
  Object.defineProperty(Then.UI, 'AccessDenied', { value: accessDenied, enumerable: true, configurable: true });
}
