import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { environment } from '../support/environment';
import type { NotificationsWorld } from '../support/notifications-world';
import { testInfrastructure } from '../support/test-infrastructure';
import { holdsThroughout, waitUntil } from '../support/wait-until';

// The push follows the consumption of the event, asynchronously.
const PUSH_TIMEOUT_MILLISECONDS = 15_000;

Given('Grace muted the live news of the order {string}', async (orderId: string) => {
  await testInfrastructure().liveChannel.mute(orderId);
});

When('shipping announces that an order is delivered:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.shippingTopic, 'OrderDelivered', JSON.parse(payload));
});

Then('Grace hears live that the order {string} left with {string}', async (orderId: string, trackingNumber: string) => {
  const { liveChannel } = testInfrastructure();
  await waitUntil(
    () => liveChannel.received.some((frame) => frame.type === 'orderShipped' && frame.orderId === orderId && frame.trackingNumber === trackingNumber),
    `Grace hears that ${orderId} left`,
    PUSH_TIMEOUT_MILLISECONDS,
  );
});

Then('Grace hears live that the order {string} was delivered', async (orderId: string) => {
  const { liveChannel } = testInfrastructure();
  await waitUntil(
    () => liveChannel.received.some((frame) => frame.type === 'orderDelivered' && frame.orderId === orderId),
    `Grace hears that ${orderId} was delivered`,
    PUSH_TIMEOUT_MILLISECONDS,
  );
});

// Nothing to wait for when nothing is pushed: the claim is that the channel stays silent for a while.
Then('Grace hears nothing live about the order {string}', async (orderId: string) => {
  const { liveChannel } = testInfrastructure();
  await holdsThroughout(async () => assert.deepStrictEqual(liveChannel.received.filter((frame) => frame.orderId === orderId), []));
});
