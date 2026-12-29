import {
  Messages,
  UseCases,
  type Actor,
  type UIActor,
  type HttpAccess,
  type HttpEntry,
  type HttpMethod,
  type HttpResponse,
  type HttpRoute,
  type InputOf,
  type MessageEntry,
  type Message,
  type MessageDefinition,
  type MessageUseCase,
  type UseCase,
  type UseCaseDefinition,
} from '../../src/index';
import type { UiEntry } from '../../src/runtime/use-cases/use-case';
import { Actors } from '../../src/entry-points/front';
import type { Same } from './same';

/** Compiled, never run: the parts of a use case and of an event, as a helper of a project names them. */
interface OrderLine {
  readonly sku: string;
  readonly quantity: number;
}
interface OrderConfirmed {
  readonly orderId: string;
}

export const accesses: Same<HttpAccess, 'authenticated' | 'restricted' | 'public' | 'login'> = true;
export const methods: Same<HttpMethod, 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'> = true;

export const ordersRoute: HttpRoute = { method: 'POST', path: '/orders' };
// @ts-expect-error — a route says its path.
export const routeWithoutPath: HttpRoute = { method: 'POST' };
// @ts-expect-error — the route is an object, no longer 'METHOD /path'.
export const routeInOneText: HttpRoute = 'POST /orders';

export const placeOrderEntry: HttpEntry<OrderLine, HttpResponse<{ id: string }>> = {
  route: ordersRoute,
  access: 'authenticated',
  exec: (http, line) => http.call<{ id: string }>({ body: { sku: line.sku, quantity: line.quantity } }),
  emptyWhen: (body) => body.id === '',
};
// @ts-expect-error — the exec returns what the entry announces.
export const entryOfAnotherResult: HttpEntry<OrderLine, HttpResponse<{ id: string }>> = { route: ordersRoute, access: 'public', exec: () => 1 };
// @ts-expect-error — the exec is given the input of the entry.
export const entryOfAnotherInput: HttpEntry<OrderLine, unknown> = { route: ordersRoute, access: 'public', exec: (http, line) => http.call({ body: line.coupon }) };
// @ts-expect-error — the body asked whether it is empty is the one the entry returns.
export const emptyByAnotherField: HttpEntry<OrderLine, HttpResponse<{ id: string }>> = { ...placeOrderEntry, emptyWhen: (body) => body.total === 0 };
// @ts-expect-error — an entry says who may call its route.
export const entryWithoutAccess: HttpEntry<void, unknown> = { route: ordersRoute, exec: (http) => http.call() };

export const placeOrderDefinition: UseCaseDefinition<OrderLine, HttpResponse<{ id: string }>> = { description: 'Place an order', http: placeOrderEntry };
// @ts-expect-error — a use case is described, for the report to name it.
export const undescribed: UseCaseDefinition<OrderLine, HttpResponse<{ id: string }>> = { http: placeOrderEntry };
const placeOrder = UseCases.create(placeOrderDefinition);
export const definitionKeepsInputAndResult: Same<typeof placeOrder, UseCase<OrderLine, HttpResponse<{ id: string }>>> = true;

export const noInput: Same<InputOf<void>, []> = true;
export const oneInput: Same<InputOf<OrderLine>, [input: OrderLine]> = true;

export const confirmation: MessageDefinition<OrderConfirmed> = { topic: 'stock', name: 'OrderConfirmed', key: (payload) => payload.orderId };
// @ts-expect-error — the key is a text read in the payload.
export const numericKey: MessageDefinition<OrderConfirmed> = { topic: 'stock', name: 'OrderConfirmed', key: () => 1 };
// @ts-expect-error — an event says its topic.
export const eventWithoutTopic: MessageDefinition<OrderConfirmed> = { name: 'OrderConfirmed' };

const orderConfirmed = Messages.create(confirmation);
export const eventKeepsItsPayload: Same<typeof orderConfirmed, Message<OrderConfirmed>> = true;
export const partitionKey: string | undefined = orderConfirmed.keyOf({ orderId: 'o-1' });
// @ts-expect-error — the payload is the event's.
orderConfirmed.keyOf({ sku: 'mug' });

export const confirmedByMessage: MessageEntry<OrderConfirmed> = { message: orderConfirmed };
// @ts-expect-error — the entry names the event declared, never its name on the wire.
export const entryByName: MessageEntry<OrderConfirmed> = { message: 'OrderConfirmed' };

const confirmOrder = UseCases.create({ description: 'Confirm an order', ...confirmedByMessage });
export const triggeredByMessageAlone: Same<typeof confirmOrder, MessageUseCase<OrderConfirmed>> = true;
declare const triggered: MessageUseCase<OrderConfirmed>;
declare const shopper: Actor;
export const itsEvent: Message<OrderConfirmed> = triggered.message;
// @ts-expect-error — a message triggers it: no actor performs it.
void shopper.performs(triggered);

export const screenEntry: UiEntry<OrderLine, void> = { access: 'public', exec: async (shopper: UIActor, line) => void line.sku.concat(shopper.name) };
declare class LoyalShopper extends Actors.Human {
  readonly loyaltyPoints: number;
}
// @ts-expect-error — whoever plays it: the exec is given no class of the project, the input says what it needs of them.
export const screenEntryOfOneClass: UiEntry<OrderLine, void> = { access: 'public', exec: async (shopper: LoyalShopper) => void shopper };
