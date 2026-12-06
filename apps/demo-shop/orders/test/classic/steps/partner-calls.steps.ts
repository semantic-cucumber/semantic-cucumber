import assert from 'node:assert/strict';

import { Then } from '@cucumber/cucumber';

import { verifyToken } from '../../../../shared/src/tokens.ts';
import { customerIdOf } from '../support/actors.ts';
import { config } from '../support/environment.ts';
import type { RecordedRequest } from '../support/partners/wiremock-client.ts';
import type { OrdersWorld } from '../support/world.ts';

Then(
  'inventory is asked to reserve {int} {string} for {actor}',
  async function (this: OrdersWorld, quantity: number, sku: string, name: string) {
    assertOneCallFromOrders(await this.env.partners.reservationRequests(), {
      orderId: this.theOrderId(),
      customer: customerIdOf(name),
      sku,
      quantity,
    });
  },
);

Then(
  'inventory is asked to release {int} {string} of the order {string}',
  async function (this: OrdersWorld, quantity: number, sku: string, orderId: string) {
    assertOneCallFromOrders(await this.env.partners.releaseRequests(), { orderId, sku, quantity });
  },
);

Then('inventory is never called', async function (this: OrdersWorld) {
  assert.deepEqual(await this.env.partners.inventoryRequests(), []);
});

Then('the payment provider is asked to refund the order {string}', async function (this: OrdersWorld, orderId: string) {
  const refunds = await this.env.partners.refundRequests();
  assert.deepEqual(refunds.map(({ body }) => body), [{ orderId }]);
});

function assertOneCallFromOrders(requests: readonly RecordedRequest[], expectedBody: unknown): void {
  assert.equal(requests.length, 1, `expected one call, got ${JSON.stringify(requests)}`);
  assert.deepEqual(requests[0]!.body, expectedBody);
  assertSentAsOrdersService(requests[0]!);
}

// Inventory only serves a service holding its rights: an unsigned call would be refused in production.
function assertSentAsOrdersService(request: RecordedRequest): void {
  const authorization = request.headers['Authorization'] ?? request.headers['authorization'] ?? '';
  const claims = verifyToken(authorization.replace(/^Bearer /, ''), config.authSecret);
  assert.deepEqual(claims, { kind: 'service', sub: 'orders', rights: ['reserve'] });
}
