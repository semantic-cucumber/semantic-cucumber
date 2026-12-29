import { parsePhrase } from '../../vocabulary/steps/phrase';
import type { PhraseOf } from '../steps/named-slots';
import type { Within } from '@semantic-cucumber/system';
import { type AnyPage, Browser } from './pages';
import { assertObservedCarries } from '../fact-checks/row-match';
import { assertOnPage } from './page/page-route';
import { madeByTheLibrary } from '../steps/semantic-operations/callbacks';
import { attributesOf, isPage } from './page/page-attributes';
import { attachAccessDenied, attachBusinessRefusal, type ThenAccessDenied, type ThenBusinessRefusal } from './access-denied-step';
import type { Legacy } from '../steps/legacy';

/**
 * What a `Then` checks on the screen alone, where the uniform `Then.Fact` does not announce it: typing `Then.UI.`
 * completes to the route reached and to the two refusals a screen tells. `RouteIs` and `Then.Fact` stand on the same
 * `Browser.route` fact.
 */
export interface ThenUi {
  /** The screen refuses the actor: the target is hidden or disabled, or a page of refusal is reached. */
  readonly AccessDenied: ThenAccessDenied;
  /** The use case is played to its end, and the screen tells it was refused on business grounds. */
  readonly BusinessRefusal: ThenBusinessRefusal;
  /** The expected route is captured by the phrase. Redirects are async: a `within('5s')` budget retries the read. */
  RouteIs<Phrase extends string | object>(pattern: PhraseOf<Phrase>, budget?: Within): Legacy;
  /** The expected route comes from a typed page, not hard-coded in the `.feature`. */
  RouteIs<Phrase extends string | object>(pattern: PhraseOf<Phrase>, page: AnyPage, budget?: Within): Legacy;
}

/** The enriched `Then` the facade stands on: a fact read on the route by `.holdsIn`. */
type ThenWithFact = {
  Fact: (pattern: string) => { holdsIn: (...args: unknown[]) => Legacy };
};

const TEXT_TYPES: ReadonlySet<string> = new Set(['string', 'word', 'text']);

/**
 * The placeholder holding the expected route: the one named `route`, otherwise the phrase's only
 * text placeholder — the actor it may also name is not a route. Refused at definition otherwise.
 */
export function routePlaceholderOf(pattern: string): string {
  const slots = parsePhrase(pattern).slots;
  if (slots.some((slot) => slot.name === 'route')) return 'route';
  const texts = slots.filter((slot) => slot.type.kind === 'named' && TEXT_TYPES.has(slot.type.name));
  if (texts.length === 1 && texts[0] !== undefined) return texts[0].name;
  throw new Error(
    `Then.UI.RouteIs('${pattern}'): the expected route is the placeholder named route, or the phrase's only ` +
      "text placeholder. Write it: 'the {customer} lands on {route:string}'.",
  );
}

/** Only registers a `Then.Fact(pattern).holdsIn` on `Browser.route`: the route fact stays unique. */
export { type ThenAccessDenied, type ThenBusinessRefusal } from './access-denied-step';

/** `Then.UI`, `Then.UI.AccessDenied` and `Then.UI.BusinessRefusal`, attached once `Then.Fact` and `Then.Result` exist. */
export function attachUiThens(Then: ThenWithFact, before: never, matcher: () => { matches(text: string, pattern: string): boolean }, after: never): void {
  attachRouteReading(Then);
  attachAccessDenied(Then as never, before, (text, pattern) => matcher().matches(text, pattern), after);
  attachBusinessRefusal(Then as never);
}

export function attachRouteReading(Then: ThenWithFact): void {
  const thenUi: Pick<ThenUi, 'RouteIs'> = {
    RouteIs(pattern: string, second?: Within | AnyPage, third?: Within): Legacy {
      const page = isPage(second) ? second : undefined;
      const budget = page ? third : (second as Within | undefined);
      const placeholder = page ? undefined : routePlaceholderOf(pattern);
      const matcher = madeByTheLibrary((rows: unknown, named: Readonly<Record<string, unknown>>) =>
        page ? assertOnPage(rows, attributesOf(page).route) : assertObservedCarries(rows, { route: named[placeholder ?? 'route'] }),
      );
      const fact = Then.Fact(pattern);
      return budget === undefined ? fact.holdsIn(Browser.route, matcher) : fact.holdsIn(Browser.route, budget, matcher);
    },
  };

  Object.defineProperty(Then, 'UI', { value: thenUi, enumerable: false, configurable: true });
}
