import {
  Browser,
  Kind,
  PageRole,
  Then,
  UI,
  within,
  type Actionable,
  type ActionTarget,
  type UIActor,
  type AnyPage,
  type CaughtObservable,
  type ElementTarget,
  type Locator,
  type Page,
  type PageScope,
  type PlainLocator,
  type ScopeRoot,
  type Selector,
  type BrowserReading,
  type ShownObservable,
  type ThenUi,
  type ToasterObservable,
  type WholeScreen,
} from '../../src/index';
import type { Same } from './same';

/** Compiled, never run: the parts of a page, as a helper of a project names them. */
declare const shopper: UIActor;
interface Toast {
  readonly text: string;
}

const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The cart',
  elements: { checkOut: UI.components.button('Check out'), total: UI.components.element(UI.by.testId('total')), toasts: UI.components.toaster(UI.by.css('.toast')) },
});

export async function opensThenActsOn(page: AnyPage, target: Actionable): Promise<void> {
  await shopper.open(page as typeof CartPage);
  await shopper.click(target);
}
void opensThenActsOn(CartPage, CartPage.checkOut);
void opensThenActsOn(CartPage, UI.components.link('Help'));
void opensThenActsOn(CartPage, UI.by.label('Gift wrapping'));
// @ts-expect-error — a page is built by UI.page or UI.layout, never written by hand.
export const handWrittenPage: AnyPage = { route: '/cart', description: 'The cart' };
// @ts-expect-error — a gesture acts on an element or a locator, never on its text.
export const targetByText: Actionable = 'Check out';

declare const addressed: Page<{ checkOut: PlainLocator }>;
export const pageKeepsTheLocatorsAsWritten: Same<typeof addressed.checkOut, PlainLocator> = true;
// @ts-expect-error — a page has the elements it declares, and no other.
void addressed.total;

export const refusedAction: ActionTarget = CartPage.checkOut;
// @ts-expect-error — what a page only shows is no action to refuse.
export const refusedReading: ActionTarget = CartPage.total;

const cssRoot: PlainLocator<'css'> = UI.by.css('main');
// @ts-expect-error — a label is no address the browser finds by itself.
export const plainLabel: PlainLocator = UI.by.label('Gift wrapping');
export const roots: readonly ScopeRoot[] = [cssRoot, UI.by.testId('cart')];
// @ts-expect-error — a root is found by itself, never inside another element.
export const narrowedRoot: ScopeRoot = { ...cssRoot, within: UI.by.css('#app') };
export const scopes: readonly PageScope[] = [cssRoot, roots, UI.wholeScreen];
// @ts-expect-error — the whole screen is said on purpose, never by a selector alone.
export const scopeByText: PageScope = 'body';
export const wholeScreenIsItsOwnType: Same<typeof UI.wholeScreen, WholeScreen> = true;
// @ts-expect-error — it is said, or not written.
export const partOfTheScreen: WholeScreen = { wholeScreen: false };

export const locator: Locator = { kind: 'role', role: 'button', name: 'Check out' };
// @ts-expect-error — a kind of locator the drivers know.
export const unknownLocator: Locator = { kind: 'xpath', value: '//main' };
export const targets: readonly ElementTarget[] = ['Check out', locator];
// @ts-expect-error — a component is given its name or a locator.
export const targetByRank: ElementTarget = 1;

export const lines: Selector<{ sku: string }> = { kind: Kind.LIST, select: '.line', data: (element) => ({ sku: element.id }) };
// @ts-expect-error — the reading gives what the selector announces.
export const linesReadAsNumbers: Selector<{ sku: string }> = { kind: Kind.LIST, select: '.line', data: (element) => element.childElementCount };

type ElementKind = 'TOASTER' | 'SECTION' | 'ELEMENT' | 'DIALOG' | 'LIST' | 'TABLE' | 'ALERT' | 'TOOLTIP' | 'DROPDOWN' | 'TABS' | 'MENU' | 'DISCLOSURE' | 'BUTTON' | 'LINK' | 'TEXTBOX' | 'CHECKBOX' | 'RADIOGROUP';
export const everyKind: Same<`${Kind}`, ElementKind> & Same<keyof typeof Kind, ElementKind> = true;
type AccessOutcome = 'CONTENT' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND';
export const everyPageRole: Same<`${PageRole}`, AccessOutcome> & Same<keyof typeof PageRole, AccessOutcome> = true;

export const routeIsRead: Same<typeof Browser.route, BrowserReading<{ readonly route: string }>> = true;
declare const shownTotal: ShownObservable<{ amount: number }>;
declare const caughtToasts: CaughtObservable<Toast>;
declare const toaster: ToasterObservable<Toast>;
Then.Fact('the total is {amount:int}').shown(shownTotal, within('2s'), (totals, { amount }) => totals.should.contain({ amount }));
// @ts-expect-error — what is read keeps the type of its observable.
Then.Fact('the total is read').shown(shownTotal, (totals) => totals.should.contain({ currency: 'EUR' }));
Then.Fact('a toast reads {text:string}').appears(caughtToasts, (toasts, { text }) => toasts.should.contain({ text }));
// @ts-expect-error — what was caught keeps the type of its observable.
Then.Fact('a toast is urgent').appears(caughtToasts, (toasts) => toasts.should.contain({ urgent: true }));
// @ts-expect-error — what was caught may be gone since: it holds nothing of the present.
Then.Fact('a toast is there').holdsIn(caughtToasts, (toasts) => toasts.should.haveCount(1));
export const visibleToastsAreShown: Same<typeof toaster.visible, ShownObservable<Toast>> = true;
export const toastsAreCaught: CaughtObservable<Toast> = toaster;
// @ts-expect-error — a journal alone does not tell what is still visible.
void caughtToasts.visible;

export const screenChecks: Same<typeof Then.UI, ThenUi> = true;
declare const thenUi: ThenUi;
thenUi.RouteIs('the shopper lands on the cart', CartPage, within('5s')).forLegacyScenarios(() => undefined);
// @ts-expect-error — the budget is written within('5s').
thenUi.RouteIs('the shopper lands on the cart', CartPage, '5s');
