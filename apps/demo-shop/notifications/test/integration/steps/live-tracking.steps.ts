import { Given, Then, throughout, When, within } from '@semantic-cucumber/cucumber';
import type { MessageDelivery } from '@semantic-cucumber/cucumber';

import { orderDelivered } from '../semantics/messages/shipping';
import { liveChannel } from '../semantics/systems/live-channel';

Given.Fact('Grace muted the live news of the order {orderId:string}').applyIn(liveChannel, (channel, { orderId }) => channel.mute(orderId));

When.MessageReceived('shipping announces that an order is delivered:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(orderDelivered, payload),
);

// The push follows the consumption asynchronously, hence the window.
Then.Fact('Grace hears live that the order {orderId:string} left with {trackingNumber:string}')
  .sent(
    liveChannel.messages.orderShipped,
    within('15s'),
    (told, { orderId, trackingNumber }) => told.should.contain({ orderId, trackingNumber }),
  );

Then.Fact('Grace hears live that the order {orderId:string} was delivered')
  .sent(
    liveChannel.messages.orderDelivered,
    within('15s'),
    (told, { orderId }) => told.should.contain({ orderId }),
  );

// Nothing to wait for when nothing is pushed: the claim is that the channel stays silent for a while.
Then.Fact('Grace hears nothing live about the order {orderId:string}')
  .not.sent(
    liveChannel.messages.orderShipped,
    throughout('3s', '500ms'),
    (told, { orderId }) => told.filter((news) => news.orderId === orderId),
  );
