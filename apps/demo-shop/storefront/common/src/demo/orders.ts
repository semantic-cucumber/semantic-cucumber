import { isCancellable } from '../orders-api';
import { ARRIVE_AFTER_MS, nextId, SHIP_AFTER_MS, type DemoDatabase, type DemoOrder } from './database';
import { json, refused, type DemoCall, type DemoResponse, type DemoService } from './http';
import { accountOf } from './tokens';

function view(order: DemoOrder) {
  return { id: order.id, customer: order.customer, sku: order.sku, quantity: order.quantity, unitPrice: order.unitPrice, status: order.status };
}

/** An order is only ever shown to whoever placed it: anyone else is told it does not exist. */
function ownOrder(call: DemoCall): { order: DemoOrder } | { refusal: DemoResponse } {
  const account = accountOf(call.database, call.request.token);
  if (account === null) return { refusal: refused(401, 'Sign in first.') };
  const order = call.database.orders.find((candidate) => candidate.id === call.params['orderId'] && candidate.customer === account.email);
  return order === undefined ? { refusal: refused(404, 'No such order.') } : { order };
}

function placeOrder({ request, database, now }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  const { sku, quantity, giftWrap } = (request.body ?? {}) as { sku?: unknown; quantity?: unknown; giftWrap?: unknown };
  if (typeof sku !== 'string' || !Number.isInteger(quantity) || (quantity as number) < 1) return refused(400, 'An order is a SKU and a quantity.');
  const product = database.products.find((candidate) => candidate.sku === sku);
  if (product?.status !== 'ON_SALE') return refused(422, `the catalogue does not sell ${sku}`);
  const count = quantity as number;
  // Without enough stock the order waits for it, as orders does: nothing ships until a delivery comes in.
  const inStock = product.available >= count;
  if (inStock) product.available -= count;
  const order: DemoOrder = {
    id: nextId(database, 'o'),
    customer: account.email,
    sku,
    quantity: count,
    unitPrice: product.price,
    giftWrap: giftWrap === true,
    placedAt: now,
    status: inStock ? 'CONFIRMED' : 'AWAITING_STOCK',
    hidden: false,
  };
  database.orders.push(order);
  if (inStock) {
    database.shipments.push({
      id: `s-${order.id.slice(2)}`,
      orderId: order.id,
      customer: account.email,
      status: 'TO_PREPARE',
      trackingNumber: null,
      dueToShipAt: now + SHIP_AFTER_MS,
      dueToArriveAt: now + SHIP_AFTER_MS + ARRIVE_AFTER_MS,
    });
  }
  return json(201, { id: order.id, status: order.status });
}

function myOrders({ request, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  const mine = database.orders.filter((order) => order.customer === account.email && !order.hidden);
  return json(200, [...mine].sort((first, second) => second.placedAt - first.placedAt).map(view));
}

function orderById(call: DemoCall): DemoResponse {
  const found = ownOrder(call);
  return 'refusal' in found ? found.refusal : json(200, view(found.order));
}

/** A parcel already with the carrier cannot be called back. */
function cancelOrder(call: DemoCall): DemoResponse {
  const found = ownOrder(call);
  if ('refusal' in found) return found.refusal;
  const { order } = found;
  const shipment = call.database.shipments.find((candidate) => candidate.orderId === order.id);
  const gone = shipment !== undefined && (shipment.status === 'HANDED_OVER' || shipment.status === 'DELIVERED');
  if (!isCancellable(order) || gone) return refused(409, `The order is ${gone ? 'on its way' : order.status}.`);
  if (order.status === 'CONFIRMED') restock(call.database, order);
  order.status = 'CANCELLED';
  if (shipment !== undefined) shipment.status = 'CANCELLED';
  return json(200, { id: order.id, status: order.status });
}

function restock(database: DemoDatabase, order: DemoOrder): void {
  const product = database.products.find((candidate) => candidate.sku === order.sku);
  if (product !== undefined) product.available += order.quantity;
}

function hideOrder(call: DemoCall): DemoResponse {
  const found = ownOrder(call);
  if ('refusal' in found) return found.refusal;
  found.order.hidden = true;
  return json(200);
}

export const ordersService: DemoService = [
  { method: 'POST', pattern: '/orders', handle: placeOrder },
  { method: 'GET', pattern: '/orders', handle: myOrders },
  { method: 'GET', pattern: '/orders/:orderId', handle: orderById },
  { method: 'POST', pattern: '/orders/:orderId/cancel', handle: cancelOrder },
  { method: 'POST', pattern: '/orders/:orderId/hide', handle: hideOrder },
];

function shipmentOfOrder({ request, params, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  const shipment = database.shipments.find((candidate) => candidate.orderId === params['orderId'] && candidate.customer === account.email);
  if (shipment === undefined) return refused(404, `No shipment for order ${params['orderId']}.`);
  return json(200, { id: shipment.id, orderId: shipment.orderId, status: shipment.status, trackingNumber: shipment.trackingNumber });
}

export const shippingService: DemoService = [{ method: 'GET', pattern: '/orders/:orderId/shipment', handle: shipmentOfOrder }];
