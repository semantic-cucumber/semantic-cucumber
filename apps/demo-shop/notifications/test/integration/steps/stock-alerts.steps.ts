import { Given, immediately, Then, throughout, When, within } from '@semantic-cucumber/cucumber';
import type { MessageDelivery, Observed } from '@semantic-cucumber/cucumber';

import { askStockAlert, cancelStockAlert } from '../semantics/domains/notification/use-cases';
import { stockReplenished } from '../semantics/messages/inventory';
import { stockAlerts, type AlertEntry, type StoredAlert } from '../semantics/domains/notification/views/stock-alerts.cache';
import { mailbox, sentMails } from '../semantics/systems/mailbox';

const alertsIn = (entries: Observed<readonly AlertEntry[]>) => entries.map((entry) => JSON.parse(entry.value) as StoredAlert);

Given.Fact('{email:string} waits for {sku:string} under the alert {alertId:string}').applyIn(stockAlerts, (stockAlerts, { email, sku, alertId }) =>
  stockAlerts.holds({ id: alertId, sku, email, categoryDeals: false }),
);

When.ActorPerforms('(the ){actor} asks to be told when {sku:string} is back, at {email:string}', ({ actor, sku, email }) =>
  actor.performs(askStockAlert, { sku, email }),
);

When.ActorPerforms('(the ){actor} takes back the alert {alertId:string}', ({ actor, alertId }) => actor.performs(cancelStockAlert, { alertId }));

When.MessageReceived('inventory announces that a product is back in stock:', (incoming: MessageDelivery, { docString: payload }) =>
  incoming.deliver(stockReplenished, payload),
);

Then.HttpStatus('(the ){actor} receives {int}');

Then.Fact('an alert on {sku:string} for {email:string} is recorded')
  .createdIn(
    stockAlerts.keys.alerts,
    (created, { sku, email }) => alertsIn(created).should.contain({ sku, email }),
  );

Then.Fact('no alert is recorded').not.changedIn(stockAlerts.keys.alerts, immediately());

// Forgotten as soon as it is mailed: the mail follows the announcement asynchronously, hence the window.
Then.Fact('the alert {alertId:string} is forgotten')
  .removedFrom(
    stockAlerts.keys.alerts,
    within('15s'),
    (removed, { alertId }) => alertsIn(removed).should.contain({ id: alertId }),
  );

Then.Fact('a back-in-stock mail for {sku:string} is sent to {to:string}').sent(mailbox.backInStock, within('15s'), (mails, { sku, to }) =>
  mails.where({ body: { recipient: to, fields: { sku } } }).should.haveCount(1),
);

// An announcement nobody waits for leaves no trace to wait for: no mail shows up for a while.
Then.Fact('no back-in-stock mail is sent').not.sent(mailbox.backInStock, throughout('3s', '500ms'), (mails) =>
  sentMails(mails),
);
