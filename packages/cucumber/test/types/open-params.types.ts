import { UI } from '../../src';
import type { Actor } from '../../src/runtime/actors/actor';

// The parameters a page is opened with, with the values an exec receives: typed `string`, not literal.
declare const actor: Actor;
declare const orderId: string;
declare const tab: string;

const OrderPage = UI.page({ route: '/orders/:orderId', scope: UI.by.css('main'), access: 'public', description: 'An order', elements: {} });
const CartPage = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: {} });

void actor.open(OrderPage, { orderId });
void actor.open(OrderPage, { orderId: 1001 });
void actor.open(OrderPage, { orderId }, { query: { tab } });
void actor.open(CartPage);
void actor.open(CartPage, {}, { query: { tab } });

// @ts-expect-error — :tab is no parameter of the route: it goes in the query.
void actor.open(OrderPage, { orderId, tab });

// @ts-expect-error — the route names :orderId, not :orderID.
void actor.open(OrderPage, { orderID: orderId });

// @ts-expect-error — the route names :orderId, which is missing.
void actor.open(OrderPage, { tab });

// @ts-expect-error — the cart takes no parameter.
void actor.open(CartPage, { orderId });
