import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { environment } from '../support/environment';
import type { NotificationsWorld } from '../support/notifications-world';
import type { SentMail } from '../support/mail-provider';
import type { CacheEntry } from '../support/redis-cache';
import { STOCK_ALERT_KEYS, testInfrastructure } from '../support/test-infrastructure';
import { waitUntil } from '../support/wait-until';
import { mailsSent, noMailFor, waitForMail } from './mails';

type StoredAlert = { id: string; sku: string; email: string; categoryDeals: boolean };

function alertsIn(entries: CacheEntry[]): StoredAlert[] {
  return entries.map((entry) => JSON.parse(entry.value) as StoredAlert);
}

Given('{string} waits for {string} under the alert {string}', async (email: string, sku: string, alertId: string) => {
  const alert: StoredAlert = { id: alertId, sku, email, categoryDeals: false };
  await testInfrastructure().cache.set(`stock-alert:${sku}:${alertId}`, JSON.stringify(alert));
});

When('(the ){word} asks to be told when {string} is back, at {string}', async function (this: NotificationsWorld, _actor: string, sku: string, email: string) {
  await this.requestAsVisitor('POST', '/stock-alerts', { sku, email });
});

When('(the ){word} takes back the alert {string}', async function (this: NotificationsWorld, _actor: string, alertId: string) {
  await this.requestAsVisitor('DELETE', `/stock-alerts/${alertId}`);
});

When('inventory announces that a product is back in stock:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.inventoryTopic, 'StockReplenished', JSON.parse(payload));
});

Then('(the ){word} receives {int}', function (this: NotificationsWorld, _actor: string, status: number) {
  assert.equal(this.response().status, status, `Body: ${JSON.stringify(this.response().body)}`);
});

Then('an alert on {string} for {string} is recorded', async function (this: NotificationsWorld, sku: string, email: string) {
  const existingKeys = new Set(this.alertsBeforeWhen().map((entry) => entry.key));
  const created = (await testInfrastructure().cache.entries(STOCK_ALERT_KEYS)).filter((entry) => !existingKeys.has(entry.key));
  assert.ok(
    alertsIn(created).some((alert) => alert.sku === sku && alert.email === email),
    `No alert on ${sku} for ${email} among ${JSON.stringify(created)}`,
  );
});

Then('no alert is recorded', async function (this: NotificationsWorld) {
  assert.deepStrictEqual(await testInfrastructure().cache.entries(STOCK_ALERT_KEYS), this.alertsBeforeWhen());
});

// Forgotten as soon as it is mailed: the mail follows the announcement asynchronously.
Then('the alert {string} is forgotten', async function (this: NotificationsWorld, alertId: string) {
  assert.ok(alertsIn(this.alertsBeforeWhen()).some((alert) => alert.id === alertId), `The alert ${alertId} did not exist before.`);
  await waitUntil(
    async () => !alertsIn(await testInfrastructure().cache.entries(STOCK_ALERT_KEYS)).some((alert) => alert.id === alertId),
    `the alert ${alertId} is forgotten`,
    15_000,
  );
});

Then('a back-in-stock mail for {string} is sent to {string}', async (sku: string, to: string) => {
  const backInStock = (mail: SentMail) => mail.kind === 'back-in-stock' && mail.recipient === to && mail.fields['sku'] === sku;
  await waitForMail(`a back-in-stock mail for ${sku} is sent to ${to}`, backInStock);
  assert.equal((await mailsSent()).filter(backInStock).length, 1, `${to} is mailed more than once about ${sku}`);
});

Then('no back-in-stock mail is sent', async () => {
  await noMailFor('no back-in-stock mail', (mail) => mail.kind === 'back-in-stock');
});
