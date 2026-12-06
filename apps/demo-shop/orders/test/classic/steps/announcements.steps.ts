import { Then } from '@cucumber/cucumber';

import { waitFor } from '../support/wait.ts';
import type { OrdersWorld } from '../support/world.ts';

Then('orders announces that the order {string} is cancelled', async function (this: OrdersWorld, orderId: string) {
  const { customer } = (await this.env.database.find(orderId)) ?? {};
  await waitFor(`an OrderCancelled event for ${orderId}`, () =>
    this.env.events
      .receivedEvents()
      .find((event) => event.type === 'OrderCancelled' && event.payload['orderId'] === orderId && event.payload['customer'] === customer),
  );
});
