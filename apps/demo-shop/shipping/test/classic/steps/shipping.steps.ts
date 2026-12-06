import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { customerEmail, SHIPPING_SERVICE_TOKEN } from '../support/actors';
import { environment } from '../support/environment';
import type { ShipmentRow } from '../support/shipments-database';
import type { ShippingWorld } from '../support/shipping-world';
import { testInfrastructure } from '../support/test-infrastructure';
import { holdsThroughout, waitUntil } from '../support/wait-until';

// The shipment follows the consumption of the event, asynchronously.
const SHIPMENT_TIMEOUT_MILLISECONDS = 15_000;

function escapeRegularExpression(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// shipping encodes the e-mail in the path: the '@' may reach WireMock as %40.
function deliveryAddressRequest(email?: string) {
  const emailPattern = email === undefined ? '.+' : escapeRegularExpression(email).replace('@', '(@|%40)');
  return {
    method: 'GET',
    urlPathPattern: `/delivery-addresses/${emailPattern}`,
    headers: { Authorization: { equalTo: `Bearer ${SHIPPING_SERVICE_TOKEN}` } },
  };
}

async function shipmentNamed(shipmentId: string): Promise<ShipmentRow | undefined> {
  return (await testInfrastructure().database.readShipments()).find((shipment) => shipment.id === shipmentId);
}

async function shipmentGoesFrom(world: ShippingWorld, shipmentId: string, from: string, to: string): Promise<ShipmentRow> {
  const before = world.shipmentsBeforeWhen().find((shipment) => shipment.id === shipmentId);
  assert.equal(before?.status, from);
  await waitUntil(async () => (await shipmentNamed(shipmentId))?.status === to, `the shipment ${shipmentId} is ${to}`, SHIPMENT_TIMEOUT_MILLISECONDS);
  return (await shipmentNamed(shipmentId))!;
}

async function shipmentCreated(world: ShippingWorld, description: string, matches: (shipment: ShipmentRow) => boolean): Promise<void> {
  await waitUntil(async () => (await world.shipmentsCreatedSinceWhen()).some(matches), description, SHIPMENT_TIMEOUT_MILLISECONDS);
}

async function announcement(description: string, matches: (event: { type: string; payload: Record<string, unknown> }) => boolean): Promise<void> {
  const { shippingEvents } = testInfrastructure();
  await waitUntil(() => shippingEvents.received.some(matches), description);
}

Given('{word} is a warehouse operator', function (this: ShippingWorld, name: string) {
  this.introduce(name, 'warehouse operator');
});

Given('{word} is a customer', function (this: ShippingWorld, name: string) {
  this.introduce(name, 'customer');
});

Given('(the ){word} presents no token', function (this: ShippingWorld, _name: string) {
  this.withdrawCarrierToken();
});

Given('customers delivers {string} in {string}', async (email: string, city: string) => {
  await testInfrastructure().wireMock.stub(deliveryAddressRequest(email), {
    status: 200,
    jsonBody: { line: '1 rue de la Paix', postalCode: '75002', city, preference: 'DEFAULT' },
  });
});

Given('customers knows no address for {string}', async (email: string) => {
  await testInfrastructure().wireMock.stub(deliveryAddressRequest(email), { status: 404, jsonBody: { error: 'unknown' } });
});

Given('customers is unavailable', async () => {
  await testInfrastructure().wireMock.stub(deliveryAddressRequest(), { status: 503, jsonBody: { error: 'unavailable' } });
});

Given(
  'a shipment {string} of the order {string} for {string} is {string} in {string}',
  async (shipmentId: string, orderId: string, customer: string, status: string, city: string) => {
    await testInfrastructure().database.holds({ id: shipmentId, orderId, customer, status, city });
  },
);

Given(
  'a shipment {string} of the order {string} for {string} is {string} in {string} with {string}',
  async (shipmentId: string, orderId: string, customer: string, status: string, city: string, trackingNumber: string) => {
    await testInfrastructure().database.holds({ id: shipmentId, orderId, customer, status, city, trackingNumber });
  },
);

Given('the parcel of the order {string} of {string} left with {string}', async (orderId: string, owner: string, trackingNumber: string) => {
  await testInfrastructure().database.holds({
    id: `s-${orderId}`,
    orderId,
    customer: customerEmail(owner),
    status: 'HANDED_OVER',
    city: 'Paris',
    trackingNumber,
  });
});

Given('the carrier labels the parcel {string}', async (trackingNumber: string) => {
  await testInfrastructure().wireMock.stub({ method: 'POST', urlPath: '/labels' }, { status: 200, jsonBody: { trackingNumber } });
});

// The carrier answers it does not know where the parcel goes: a business answer, not the carrier down.
Given('the carrier does not deliver to {string}', async (_city: string) => {
  await testInfrastructure().wireMock.stub({ method: 'POST', urlPath: '/labels' }, { status: 404, jsonBody: { error: 'not served' } });
});

Given('the carrier accepts to cancel the label {string}', async (trackingNumber: string) => {
  await testInfrastructure().wireMock.stub({ method: 'DELETE', urlPath: `/labels/${trackingNumber}` }, { status: 200, jsonBody: { trackingNumber } });
});

When('inventory announces that the order {string} of {string} is confirmed', async function (this: ShippingWorld, orderId: string, customer: string) {
  await this.publish(environment.inventoryTopic, 'OrderConfirmed', { orderId, customer, sku: 'mug-blue', quantity: 1 });
});

When('orders announces that the order {string} of {string} is cancelled', async function (this: ShippingWorld, orderId: string, customer: string) {
  await this.publish(environment.ordersTopic, 'OrderCancelled', { orderId, customer });
});

When('(the ){word} hands the shipment {string} over', async function (this: ShippingWorld, actor: string, shipmentId: string) {
  await this.requestAs(actor, 'POST', `/shipments/${shipmentId}/dispatch`);
});

When('(the ){word} reports the parcel {string} delivered', async function (this: ShippingWorld, actor: string, trackingNumber: string) {
  await this.requestAs(actor, 'POST', '/carrier-webhooks/delivered', { trackingNumber });
});

When('(the ){word} tracks the parcel of the order {string}', async function (this: ShippingWorld, actor: string, orderId: string) {
  await this.requestAs(actor, 'GET', `/orders/${orderId}/shipment`);
});

Then('(the ){word} receives {int}', function (this: ShippingWorld, _actor: string, status: number) {
  assert.equal(this.response().status, status, `Body: ${JSON.stringify(this.response().body)}`);
});

Then('(the ){word} is shown the tracking number {string}', function (this: ShippingWorld, _actor: string, trackingNumber: string) {
  assert.equal((this.response().body as { trackingNumber: string }).trackingNumber, trackingNumber);
});

Then('a shipment of the order {string} is created {string} to {string}', async function (this: ShippingWorld, orderId: string, status: string, city: string) {
  await shipmentCreated(this, `a shipment of ${orderId} is created ${status} to ${city}`, (shipment) =>
    shipment.order_id === orderId && shipment.status === status && shipment.city === city,
  );
});

Then('a shipment of the order {string} is created {string}', async function (this: ShippingWorld, orderId: string, status: string) {
  await shipmentCreated(this, `a shipment of ${orderId} is created ${status}`, (shipment) =>
    shipment.order_id === orderId && shipment.status === status && shipment.city === null,
  );
});

// A parcel the carrier has not labelled yet: its tracking number is still empty.
Then('the shipment of the order {string} awaits its label', async function (this: ShippingWorld, orderId: string) {
  await shipmentCreated(this, `the shipment of ${orderId} awaits its label`, (shipment) =>
    shipment.order_id === orderId && shipment.tracking_number === null,
  );
});

Then('no shipment is created', async function (this: ShippingWorld) {
  await holdsThroughout(async () => assert.deepStrictEqual(await this.shipmentsCreatedSinceWhen(), []));
});

Then('no shipment is changed', async function (this: ShippingWorld) {
  assert.deepStrictEqual(await testInfrastructure().database.readShipments(), this.shipmentsBeforeWhen());
});

Then('no shipment is changed for a while', async function (this: ShippingWorld) {
  await holdsThroughout(async () => assert.deepStrictEqual(await testInfrastructure().database.readShipments(), this.shipmentsBeforeWhen()));
});

Then('the shipment {string} goes from {string} to {string}', async function (this: ShippingWorld, shipmentId: string, from: string, to: string) {
  await shipmentGoesFrom(this, shipmentId, from, to);
});

Then(
  'the shipment {string} goes from {string} to {string} with the tracking number {string}',
  async function (this: ShippingWorld, shipmentId: string, from: string, to: string, trackingNumber: string) {
    const after = await shipmentGoesFrom(this, shipmentId, from, to);
    assert.equal(after.tracking_number, trackingNumber);
  },
);

Then('the carrier is asked for a label for the order {string}', async (orderId: string) => {
  const requests = await testInfrastructure().wireMock.requestsMatching({ method: 'POST', urlPath: '/labels' });
  const references = requests.map((request) => (JSON.parse(request.body) as { reference: string }).reference);
  assert.ok(references.includes(orderId), `No label asked for ${orderId}: ${JSON.stringify(references)}`);
});

// shipping publishes before answering, but the suite's consumer receives the message a little later.
Then('shipping announces that the order {string} is shipped with {string}', async (orderId: string, trackingNumber: string) => {
  await announcement(`shipping announces ${orderId} shipped`, (event) =>
    event.type === 'OrderShipped' && event.payload['orderId'] === orderId && event.payload['trackingNumber'] === trackingNumber,
  );
});

Then('shipping announces that the order {string} is delivered', async (orderId: string) => {
  await announcement(`shipping announces ${orderId} delivered`, (event) => event.type === 'OrderDelivered' && event.payload['orderId'] === orderId);
});
