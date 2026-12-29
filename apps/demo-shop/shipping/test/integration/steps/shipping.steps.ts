import { Given, immediately, Then, throughout, When, within, type MessageDelivery } from '@semantic-cucumber/cucumber';
import { handOver, reportDelivery, trackParcel } from '../semantics/domains/shipping/use-cases';
import { orderConfirmed } from '../semantics/messages/inventory';
import { orderCancelled } from '../semantics/messages/orders';
import { shipmentsDb, type ShipmentRow } from '../semantics/domains/shipping/views/shipments.db';
import { shippingEvents } from '../semantics/domains/shipping/views/shipping-events';
import { customerEmail } from '../semantics/actors/customer.actor';
import { carrier } from '../semantics/systems/carrier';
import { customers } from '../semantics/systems/customers';

type Status = ShipmentRow['status'];

Given.Fact('customers delivers {email:string} in {city:string}').applyIn(customers.readDeliveryAddress, (readDeliveryAddress, { email, city }) =>
  readDeliveryAddress.whenParams({ email }).succeedsWith(200, { line: '1 rue de la Paix', postalCode: '75002', city, preference: 'DEFAULT' }),
);

Given.Fact('customers knows no address for {email:string}').applyIn(customers.readDeliveryAddress, (readDeliveryAddress, { email }) =>
  readDeliveryAddress.whenParams({ email }).unknownResource(),
);

Given.Fact('customers is unavailable').applyIn(customers, (customers) => customers.unavailable());

Given.Fact('a shipment {shipmentId:string} of the order {orderId:string} for {customer:string} is {status:string} in {city:string}')
  .applyIn(
    shipmentsDb,
    (shipmentsDb, { shipmentId, orderId, customer, status, city }) => shipmentsDb.holds({ id: shipmentId, orderId, customer, status: status as Status, city }),
  );

Given.Fact('a shipment {shipmentId:string} of the order {orderId:string} for {customer:string} is {status:string} in {city:string} with {trackingNumber:string}')
  .applyIn(
    shipmentsDb,
    (shipmentsDb, { shipmentId, orderId, customer, status, city, trackingNumber }) =>
      shipmentsDb.holds({ id: shipmentId, orderId, customer, status: status as Status, city, trackingNumber }),
  );

// The order is placed in its owner's scope, which the customer's scopes() compare with.
Given.ResourceInScope('the parcel of the order {orderId:resource} of {owner:scope} left with {trackingNumber:string}').applyIn(
  shipmentsDb,
  (shipmentsDb, { orderId, owner, trackingNumber }) =>
    shipmentsDb.holds({ id: `s-${orderId}`, orderId, customer: customerEmail(owner), status: 'HANDED_OVER', city: 'Paris', trackingNumber }),
);

Given.Fact('the carrier labels the parcel {trackingNumber:string}').applyIn(carrier.createLabel, (createLabel, { trackingNumber }) =>
  createLabel.succeedsWith(200, { trackingNumber }),
);

// The carrier answers it does not know where the parcel goes: a business answer, not the carrier down.
Given.Fact('the carrier does not deliver to {city:string}').applyIn(carrier.createLabel, (createLabel) => createLabel.unknownResource());

Given.Fact('the carrier accepts to cancel the label {trackingNumber:string}').applyIn(carrier.cancelLabel, (cancelLabel, { trackingNumber }) =>
  cancelLabel.whenParams({ trackingNumber }).succeedsWith(200),
);

Given.ActorSignedOut('(the ){actor} presents no token');

When.MessageReceived(
  'inventory announces that the order {orderId:string} of {customer:string} is confirmed',
  (incoming: MessageDelivery, { orderId, customer }) => incoming.deliver(orderConfirmed, { orderId, customer, sku: 'mug-blue', quantity: 1 }),
);

When.MessageReceived(
  'orders announces that the order {orderId:string} of {customer:string} is cancelled',
  (incoming: MessageDelivery, { orderId, customer }) => incoming.deliver(orderCancelled, { orderId, customer }),
);

When.ActorPerforms('(the ){actor} hands the shipment {shipmentId:string} over', ({ actor, shipmentId }) => actor.performs(handOver, { shipmentId }));

When.ActorPerforms('(the ){actor} reports the parcel {trackingNumber:string} delivered', ({ actor, trackingNumber }) =>
  actor.performs(reportDelivery, { trackingNumber }),
);

When.ActorPerforms('(the ){actor} tracks the parcel of the order {orderId:resource}', ({ actor, orderId }) => actor.performs(trackParcel, { orderId }));

Then.HttpStatus('(the ){actor} receives {int}');

Then.Result('(the ){actor} is shown the tracking number {trackingNumber:string}').of(trackParcel, (result, { trackingNumber }) =>
  result.body.should.match({ trackingNumber }),
);

// The shipment follows the consumption of the event, asynchronously: hence the windows.
Then.Fact('a shipment of the order {orderId:string} is created {status:string} to {city:string}')
  .createdIn(
    shipmentsDb.tables.shipments,
    within('15s'),
    (created, { orderId, status, city }) => created.should.contain({ order_id: orderId, status: status as Status, city }),
  );

Then.Fact('a shipment of the order {orderId:string} is created {status:string}')
  .createdIn(
    shipmentsDb.tables.shipments,
    within('15s'),
    (created, { orderId, status }) => created.should.contain({ order_id: orderId, status: status as Status, city: null }),
  );

Then.Fact('the shipment of the order {orderId:string} awaits its label')
  .createdIn(
    shipmentsDb.tables.awaitingLabel,
    within('15s'),
    (created, { orderId }) => created.should.contain({ order_id: orderId }),
  );

Then.Fact('no shipment is created').not.createdIn(shipmentsDb.tables.shipments, throughout('3s', '500ms'));

Then.Fact('no shipment is changed').not.changedIn(shipmentsDb.tables.shipments, immediately());

Then.Fact('no shipment is changed for a while').not.changedIn(shipmentsDb.tables.shipments, throughout('3s', '500ms'));

Then.Fact('the shipment {shipmentId:string} goes from {from:string} to {to:string}')
  .updatedIn(
    shipmentsDb.tables.shipments,
    within('15s'),
    (updated, { shipmentId, from, to }) =>
      updated.should.contain({ before: { id: shipmentId, status: from as Status }, after: { id: shipmentId, status: to as Status } }),
  );

Then.Fact('the shipment {shipmentId:string} goes from {from:string} to {to:string} with the tracking number {trackingNumber:string}')
  .updatedIn(
    shipmentsDb.tables.shipments,
    (updated, { shipmentId, from, to, trackingNumber }) =>
      updated.should.contain({
        before: { id: shipmentId, status: from as Status },
        after: { id: shipmentId, status: to as Status, tracking_number: trackingNumber },
      }),
  );

Then.Fact('the carrier is asked for a label for the order {reference:string}').requested(carrier.createLabel, (calls, { reference }) =>
  calls.should.contain({ body: { reference } }),
);

Then.Fact('shipping announces that the order {orderId:string} is shipped with {trackingNumber:string}')
  .sent(
    shippingEvents.topics.shipping,
    within('10s'),
    (published, { orderId, trackingNumber }) => published.should.contain({ type: 'OrderShipped', payload: { orderId, trackingNumber } }),
  );

Then.Fact('shipping announces that the order {orderId:string} is delivered')
  .sent(
    shippingEvents.topics.shipping,
    within('10s'),
    (published, { orderId }) => published.should.contain({ type: 'OrderDelivered', payload: { orderId } }),
  );
