import { Given, Then, throughout, When, within } from '@semantic-cucumber/cucumber';
import type { MessageDelivery } from '@semantic-cucumber/cucumber';

import { customerDeleted, customerRegistered } from '../semantics/messages/customers';
import { orderConfirmed, stockShortage } from '../semantics/messages/inventory';
import { orderShipped } from '../semantics/messages/shipping';
import { notifiedMails } from '../semantics/domains/notification/views/notified.cache';
import { mailbox, mailsAbout } from '../semantics/systems/mailbox';

// A previous delivery of the same event, already mailed: what a redelivery finds.
Given.Fact('the confirmation of the order {orderId:string} was already mailed to {customer:string}')
  .applyIn(
    notifiedMails,
    (notifiedMails, { orderId, customer }) => notifiedMails.remember('order-confirmed', orderId, customer),
  );

When.MessageReceived('inventory announces that an order is confirmed:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(orderConfirmed, payload),
);

When.MessageReceived('inventory announces a stock shortage:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(stockShortage, payload),
);

// The mail follows the consumption asynchronously, hence the window.
Then.Fact('an order confirmation mail for the order {orderId:string} is sent to {to:string}')
  .sent(
    mailbox.orderConfirmed,
    within('15s'),
    (mails, { orderId, to }) => mails.should.contain({ body: { recipient: to, fields: { orderId } } }),
  );

Then.Fact('an awaiting-stock mail for the order {orderId:string} is sent to {to:string}')
  .sent(
    mailbox.awaitingStock,
    within('15s'),
    (mails, { orderId, to }) => mails.should.contain({ body: { recipient: to, fields: { orderId } } }),
  );

// An ignored event leaves no trace to wait for: the honest claim is that no mail
// shows up for a while — "stays true" (throughout), not "ends up true" (within).
Then.Fact('no mail is sent about the order {orderId:string}').not.sent(mailbox, throughout('3s', '500ms'), (delta, { orderId }) =>
  mailsAbout(delta, orderId),
);

Then.Fact('the confirmation of the order {orderId:string} is remembered as mailed to {customer:string}')
  .createdIn(
    notifiedMails.keys.notified,
    within('15s'),
    (created, { orderId, customer }) =>
      created.should.contain({ key: `notified:order-confirmed:${orderId}`, value: customer }),
  );

When.MessageReceived('customers announces that a customer registered:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(customerRegistered, payload),
);

When.MessageReceived('customers announces that an account was deleted:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(customerDeleted, payload),
);

Then.Fact('a welcome mail is sent to {to:string}')
  .sent(
    mailbox.welcome,
    within('15s'),
    (mails, { to }) => mails.should.contain({ body: { recipient: to } }),
  );

Then.Fact('a mail confirming the deletion is sent to {to:string}')
  .sent(
    mailbox.accountDeleted,
    within('15s'),
    (mails, { to }) => mails.should.contain({ body: { recipient: to } }),
  );

When.MessageReceived('shipping announces that an order is shipped:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(orderShipped, payload),
);

Then.Fact('a mail telling the parcel of the order {orderId:string} left is sent to {to:string} with {trackingNumber:string}')
  .sent(
    mailbox.orderShipped,
    within('15s'),
    (mails, { orderId, to, trackingNumber }) => mails.should.contain({ body: { recipient: to, fields: { orderId, trackingNumber } } }),
  );
