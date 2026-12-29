import assert from 'node:assert/strict';

import { Given, immediately, Then, When, within } from '@semantic-cucumber/cucumber';
import { customerEmail } from '../semantics/actors/customer.actor';
import { cancelOrder, hideOrder, listOrders, placeOrder, refundOrder } from '../semantics/domains/ordering/use-cases';
import { ordersDb, type OrderRow } from '../semantics/domains/ordering/views/orders.db';
import { orderAuditDb } from '../semantics/domains/ordering/views/order-audit.db';
import { orderEvents } from '../semantics/domains/ordering/views/order-events';
import { catalog } from '../semantics/systems/catalog';
import { inventory } from '../semantics/systems/inventory';
import { payments } from '../semantics/systems/payments';

// The catalogue keeps prices in cents; a phrase writes them as a shopper reads them.
Given.Fact('the catalog sells {sku:string} at {price:float}').applyIn(catalog.readProduct, (readProduct, { sku, price }) =>
  readProduct.whenParams({ sku }).succeedsWith(200, { sku, price: Math.round(price * 100), status: 'ON_SALE' }),
);

Given.Fact('the catalog no longer sells {sku:string}').applyIn(catalog.readProduct, (readProduct, { sku }) => readProduct.whenParams({ sku }).unknownResource());

Given.Fact('the catalog is unavailable').applyIn(catalog, (catalog) => catalog.unavailable());

Given.Fact('inventory can reserve the stock').applyIn(inventory.reserveStock, (reserveStock) =>
  reserveStock.succeedsWith(200, { outcome: 'RESERVED' }),
);

Given.Fact('inventory is out of stock').applyIn(inventory.reserveStock, (reserveStock) =>
  reserveStock.succeedsWith(200, { outcome: 'SHORTAGE' }),
);

Given.Fact('{customer} has an order {orderId:string} that is {status:string}').applyIn(ordersDb, (ordersDb, { customer, orderId, status }) =>
  ordersDb.tables.orders.insert({
    id: orderId,
    customer: customer.email,
    sku: 'mug-blue',
    quantity: 1,
    status: status as OrderRow['status'],
    visibility: 'SHOWN',
  }),
);

// The dates order the history: the latest placed comes first.
Given.Fact('{customer} placed these orders:').applyIn(ordersDb, (ordersDb, { customer, table }) =>
  ordersDb.tables.orders.insert(table, { defaults: { customer: customer.email, sku: 'mug-blue', quantity: 1, visibility: 'SHOWN' } }),
);

Given.Fact('{customer} placed the order {orderId:string} under the idempotency key {key:string}').applyIn(ordersDb, (ordersDb, { customer, orderId, key }) =>
  ordersDb.tables.orders.insert({
    id: orderId,
    customer: customer.email,
    sku: 'mug-blue',
    quantity: 2,
    status: 'CONFIRMED',
    visibility: 'SHOWN',
    idempotency_key: key,
  }),
);

Given.Fact('inventory is unavailable').applyIn(inventory, (inventory) => inventory.unavailable());

Given.Fact('inventory can release the stock').applyIn(inventory.releaseStock, (releaseStock) => releaseStock.succeedsWith(204));

Given.Fact('inventory cannot release the stock').applyIn(inventory.releaseStock, (releaseStock) => releaseStock.unavailable());

// One fact, two systems: the order is cancelled in orders, and its payment is known to the provider,
// which will pay it back. Written as two phrases, the Gherkin would follow the topology.
Given.Fact('{customer} paid the order {orderId:string}, since cancelled')
  .applyIn(ordersDb, (db, { customer, orderId }) =>
    db.tables.orders.insert({ id: orderId, customer: customer.email, sku: 'mug-blue', quantity: 1, status: 'CANCELLED', visibility: 'SHOWN' }),
  )
  .applyIn(payments.refundPayment, (refundPayment, { orderId }) => refundPayment.whenBody.matches({ orderId }).succeedsWith(200, { orderId }));

// The order is placed in its owner's scope, which the customer's scopes() compare with.
Given.ResourceInScope('an order {orderId:resource} placed by {owner:scope}').applyIn(ordersDb, (db, { orderId, owner }) =>
  db.tables.orders.insert({ id: orderId, customer: customerEmail(owner), sku: 'mug-blue', quantity: 1, status: 'CONFIRMED', visibility: 'SHOWN' }),
);

Given.Fact('the payment provider is unavailable').applyIn(payments, (payments) => payments.unavailable());

When.ActorPerforms('(the ){actor} orders {quantity:int} unit(s) of {sku:string}', 'the current route', ({ actor: customer, quantity, sku }) => customer.performs(placeOrder.by('current'), { sku, quantity }))
  .via('the legacy route', ({ actor: customer, quantity, sku }) => customer.performs(placeOrder.by('legacy'), { sku, quantity }));

When.ActorPerforms('(the ){actor} orders {quantity:int} unit(s) of {sku:string}, gift wrapped', ({ actor: customer, quantity, sku }) =>
  customer.performs(placeOrder.by('current'), { sku, quantity, giftWrap: true }),
);

When.ActorPerforms('(the ){actor} orders {quantity:int} unit(s) of {sku:string} again, under the idempotency key {key:string}', ({ actor: customer, quantity, sku, key }) =>
  customer.performs(placeOrder.by('current'), { sku, quantity, giftWrap: false, idempotencyKey: key }),
);

When.ActorPerforms('(the ){actor} lists their orders', ({ actor }) => actor.performs(listOrders));

When.ActorPerforms('(the ){actor} cancels the order {orderId:string}', ({ actor, orderId }) =>
  actor.performs(cancelOrder, { orderId }),
);

When.ActorPerforms('(the ){actor} hides the order {orderId:resource}', ({ actor, orderId }) =>
  actor.performs(hideOrder, { orderId }),
);

When.ActorPerforms('(the ){actor} refunds the order {orderId:string}', ({ actor, orderId }) =>
  actor.performs(refundOrder, { orderId }),
);

Then.HttpStatus('(the ){actor} receives {int}');

// In the order the history gives them, the latest placed first: a comparison without order would not see two orders swapped.
Then.Result('{actor} is shown the orders {orderIds:string}').of(listOrders, (result, { orderIds }) =>
  result.body.map((order) => order.id).should.containExactlyInOrder(orderIds.split(', ')),
);

Then.Result('{actor} is given the address of the order placed').of(placeOrder, (result) =>
  result.should.satisfy(({ headers, body }) => assert.equal(headers.location, `/orders/${body.id}`)),
);

Then.Result('{actor} is answered the order {orderId:string}').of(placeOrder, (result, { orderId }) =>
  result.should.match({ body: { id: orderId }, headers: { location: `/orders/${orderId}` } }),
);

Then.Result('{actor} is shown no order').of(listOrders, (result) => result.body.should.beEmpty());

// The order is recorded in the name of the signed-in customer, taken from the token.
Then.Fact('an order of {quantity:int} {sku:string} is recorded for {customer} as {status:string}')
  .createdIn(
    ordersDb.tables.orders,
    (created, { quantity, sku, customer, status }) =>
      created.should.contain({ sku, quantity, customer: customer.email, status }),
  );

Then.Fact('the following order is recorded:').createdIn(ordersDb.tables.orders, (created, { table }) => created.should.contain(table));

Then.Fact('the order is recorded gift wrapped').createdIn(ordersDb.tables.orders, (created) =>
  created.should.contain({ packaging: 'GIFT_WRAPPED' }),
);

Then.Fact('the order is recorded at {price:float} per unit')
  .createdIn(
    ordersDb.tables.orders,
    (created, { price }) => created.should.contain({ unit_price: Math.round(price * 100) }),
  );

Then.Fact('no order is recorded').not.changedIn(ordersDb.tables.orders, immediately());

Then.Fact('the order {orderId:string} is now {status:string}')
  .updatedIn(
    ordersDb.tables.orders,
    (updated, { orderId, status }) =>
      updated.should.contain({ after: { id: orderId, status } }),
  );

Then.Fact('no order is changed')
  .not.changedIn(ordersDb.tables.orders, immediately())
  .not.changedIn(orderAuditDb.tables.events, immediately());

Then.Fact('the order {orderId:string} is now hidden')
  .updatedIn(
    ordersDb.tables.orders,
    (updated, { orderId }) =>
      updated.should.contain({ after: { id: orderId, visibility: 'HIDDEN' } }),
  );

// The audit base sits beside the business one, on the same server: a qualified table name reaches it.
Then.Fact('the audit trail records the order as {event:string}')
  .createdIn(
    orderAuditDb.tables.events,
    (events, { event }) => events.should.contain({ event }),
  );

Then.Fact('inventory is asked to reserve {quantity:int} {sku:string} for {customer}')
  .requested(
    inventory.reserveStock,
    (calls, { quantity, sku, customer }) =>
      calls.should.containExactly([{ body: { orderId: customer.resultOf(placeOrder).body.id, customer: customer.email, sku, quantity } }]),
  );

Then.Fact('inventory is asked to release {quantity:int} {sku:string} of the order {orderId:string}')
  .requested(
    inventory.releaseStock,
    (calls, { quantity, sku, orderId }) => calls.where({ body: { quantity, sku, orderId } }).should.haveCount(1),
  );

Then.Fact('inventory is never called').not.requested(inventory, immediately());

Then.Fact('the payment provider is asked to refund the order {orderId:string}').requested(payments.refundPayment, (calls, { orderId }) =>
  calls.should.contain({ body: { orderId } }),
);

// One fact, two proofs: the provider is asked to pay the customer back, and the order says it is refunded.
Then.Fact('the order {orderId:string} is refunded')
  .requested(payments.refundPayment, (calls, { orderId }) => calls.should.contain({ body: { orderId } }))
  .updatedIn(ordersDb.tables.orders, (updates, { orderId }) => updates.should.contain({ after: { id: orderId, status: 'REFUNDED' } }));

// orders publishes before answering, but the suite's consumer receives the message a little later.
Then.Fact('orders announces that the order {orderId:string} is cancelled')
  .sent(
    orderEvents.topics.orders,
    within('10s'),
    (published, { orderId }) => published.should.contain({ type: 'OrderCancelled', payload: { orderId } }),
  );
