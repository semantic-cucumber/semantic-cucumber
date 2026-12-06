import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { environment } from '../support/environment';
import type { NotificationsWorld } from '../support/notifications-world';
import { testInfrastructure } from '../support/test-infrastructure';
import { waitUntil } from '../support/wait-until';
import { noMailFor, waitForMail } from './mails';

// A previous delivery of the same event, already mailed: what a redelivery finds.
Given('the confirmation of the order {string} was already mailed to {string}', async (orderId: string, customer: string) => {
  await testInfrastructure().cache.set(`notified:order-confirmed:${orderId}`, customer);
});

When('inventory announces that an order is confirmed:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.inventoryTopic, 'OrderConfirmed', JSON.parse(payload));
});

When('inventory announces a stock shortage:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.inventoryTopic, 'StockShortage', JSON.parse(payload));
});

When('customers announces that a customer registered:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.customersTopic, 'CustomerRegistered', JSON.parse(payload));
});

When('customers announces that an account was deleted:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.customersTopic, 'CustomerDeleted', JSON.parse(payload));
});

When('shipping announces that an order is shipped:', async function (this: NotificationsWorld, payload: string) {
  await this.publish(environment.shippingTopic, 'OrderShipped', JSON.parse(payload));
});

Then('an order confirmation mail for the order {string} is sent to {string}', async (orderId: string, to: string) => {
  await waitForMail(`an order confirmation of ${orderId} is mailed to ${to}`, (mail) =>
    mail.kind === 'order-confirmed' && mail.recipient === to && mail.fields['orderId'] === orderId,
  );
});

Then('an awaiting-stock mail for the order {string} is sent to {string}', async (orderId: string, to: string) => {
  await waitForMail(`an awaiting-stock mail of ${orderId} is sent to ${to}`, (mail) =>
    mail.kind === 'order-awaiting-stock' && mail.recipient === to && mail.fields['orderId'] === orderId,
  );
});

Then(
  'a mail telling the parcel of the order {string} left is sent to {string} with {string}',
  async (orderId: string, to: string, trackingNumber: string) => {
    await waitForMail(`a shipped mail of ${orderId} is sent to ${to}`, (mail) =>
      mail.kind === 'order-shipped' && mail.recipient === to && mail.fields['orderId'] === orderId && mail.fields['trackingNumber'] === trackingNumber,
    );
  },
);

Then('a welcome mail is sent to {string}', async (to: string) => {
  await waitForMail(`a welcome mail is sent to ${to}`, (mail) => mail.kind === 'welcome' && mail.recipient === to);
});

Then('a mail confirming the deletion is sent to {string}', async (to: string) => {
  await waitForMail(`a deletion mail is sent to ${to}`, (mail) => mail.kind === 'account-deleted' && mail.recipient === to);
});

Then('no mail is sent about the order {string}', async (orderId: string) => {
  await noMailFor(`no mail about ${orderId}`, (mail) => mail.fields['orderId'] === orderId);
});

Then('the confirmation of the order {string} is remembered as mailed to {string}', async (orderId: string, customer: string) => {
  const key = `notified:order-confirmed:${orderId}`;
  await waitUntil(async () => (await testInfrastructure().cache.entries(key)).length > 0, `${key} is remembered`, 15_000);
  assert.deepStrictEqual(await testInfrastructure().cache.entries(key), [{ key, value: customer }]);
});
