import { UI, within, type UIActor } from '../../src';
import type { ThenAccessDenied } from '../../src/runtime/front/access-denied-step';

// What a page declares: the components it reads and acts on, apart from the bare locators it only acts on.
declare const actor: UIActor;
declare const AccessDenied: ThenAccessDenied;

const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The cart',
  elements: { checkOut: UI.components.button('Check out'), help: UI.components.link('Help'), total: UI.components.element(UI.by.testId('total')), giftWrap: UI.by.label('Gift wrapping') },
});

void actor.click(CartPage.checkOut);
void actor.click(CartPage.giftWrap);
void actor.fill(CartPage.giftWrap, 'yes');
void actor.dragTo(CartPage.checkOut, CartPage.giftWrap);
void AccessDenied('the visitor cannot check out').hides(CartPage.checkOut);
void AccessDenied('the visitor cannot get help').disables(CartPage.help);
void AccessDenied('the visitor cannot wrap the gift').hides(CartPage.giftWrap);

// @ts-expect-error — a bare locator is acted on, never read.
void CartPage.giftWrap.mark();

const ShortPage = UI.page({ route: '/s', scope: UI.by.css('main'), access: 'public', description: 'S', elements: { dialog: UI.components.dialog('Archive', { confirm: UI.by.css('.ok') }), toasts: UI.components.toaster(UI.by.css('.t')), raw: { kind: 'css', value: '.raw' } } });
void actor.confirm(ShortPage.dialog);
void ShortPage.toasts.visible;
void actor.click(ShortPage.raw);
UI.layout({ description: 'L', scope: UI.by.css('header'), elements: { menu: UI.by.css('.menu'), nav: UI.components.tabs(UI.by.css('nav')) } }).menu.kind;

UI.page({
  route: '/b',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'B',
  // @ts-expect-error — an element is a component or a bare locator.
  elements: { total: 'total' },
});

// @ts-expect-error — what a page only shows is no target of a refusal.
void AccessDenied('the visitor sees no total').hides(CartPage.total);

// @ts-expect-error — a name the page does not declare.
void CartPage.targets;

// Every name is the user's: an element may be called as the library's own facts of the page are.
const ProductPage = UI.page({
  route: '/products/:sku',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A product',
  elements: { description: UI.components.element(UI.by.testId('description')), route: UI.components.link('Back'), scope: UI.by.label('Delivery area') },
});
void actor.open(ProductPage, { sku: 'lamp-1' });
void actor.click(ProductPage.route);
void actor.fill(ProductPage.scope, 'Lyon');
void ProductPage.description.mark();

// @ts-expect-error — the route still asks for its parameters, whatever the elements are named.
void actor.open(ProductPage);

// The scope a page declares: required, found by CSS or a test id, one element or the several roots of a layout.
UI.page({ route: '/c', scope: UI.by.css('main'), access: 'public', description: 'C', elements: {} });
UI.page({ route: '/d', scope: UI.by.testId('wishlist'), access: 'public', description: 'D', elements: {} });
UI.page({ route: '/e', scope: UI.wholeScreen, access: 'public', description: 'E', elements: {} });
UI.layout({ description: 'Chrome', scope: [UI.by.css('header'), UI.by.css('footer')], elements: {} });

// @ts-expect-error — a page says where it is shown.
UI.page({ route: '/f', access: 'public', description: 'F', elements: {} });

// @ts-expect-error — the layout too.
UI.layout({ description: 'Chrome', elements: {} });

// @ts-expect-error — a scope found by a role: the browser tells which container holds an element only by CSS or test id.
UI.page({ route: '/g', scope: UI.by.role('main'), access: 'public', description: 'G', elements: {} });

// @ts-expect-error — nor by a text.
UI.page({ route: '/h', scope: UI.by.text('Cart'), access: 'public', description: 'H', elements: {} });

// @ts-expect-error — a scope narrowed by another element is no single container.
UI.page({ route: '/i', scope: { ...UI.by.css('main'), within: UI.by.css('#app') }, access: 'public', description: 'I', elements: {} });

// A list kept in a constant of the project, as a layout's roots shared by several suites.
const CHROME = [UI.by.css('header'), UI.by.css('footer')];
UI.layout({ description: 'Chrome', scope: CHROME, elements: {} });

AccessDenied('the visitor is sent to sign in').notifiedBy(CartPage);
AccessDenied('the visitor is told why').notifiedBy(CartPage.total);
// @ts-expect-error an object that is neither a page nor something on screen says nothing
AccessDenied('the visitor is told nothing').notifiedBy({});

AccessDenied('the visitor is told {reason:string}').notifiedBy(CartPage.total, (blocks, { reason }) => blocks.should.contain({ text: reason }));
AccessDenied('the visitor is told why, later').notifiedBy(CartPage.total, within('10s'), (blocks) => blocks.should.haveCount(1));
// @ts-expect-error a page is judged by its route alone: nothing of it is read by a callback.
AccessDenied('the visitor is sent away').notifiedBy(CartPage, () => undefined);
