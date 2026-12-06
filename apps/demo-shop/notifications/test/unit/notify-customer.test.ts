import { describe, expect, it } from 'vitest';

import {
  mailForEvent,
  notificationKey,
  notifyCustomer,
  type Mail,
  type NotificationLedger,
} from '../../src/notify-customer.ts';

class RecordingMailer {
  readonly sent: Mail[] = [];
  failing = false;

  async send(mail: Mail): Promise<void> {
    if (this.failing) throw new Error('mail provider down');
    this.sent.push(mail);
  }
}

class MemoryLedger implements NotificationLedger {
  readonly claimed = new Set<string>();

  async claim(mail: Mail): Promise<boolean> {
    if (this.claimed.has(notificationKey(mail))) return false;
    this.claimed.add(notificationKey(mail));
    return true;
  }

  async release(mail: Mail): Promise<void> {
    this.claimed.delete(notificationKey(mail));
  }
}

const confirmed = {
  type: 'OrderConfirmed',
  payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 2 },
};

const shortage = {
  type: 'StockShortage',
  payload: { orderId: 'o-2', customer: 'bob@demo-shop.test', sku: 'mug-red', requested: 3, available: 1 },
};

describe('choosing the mail for an event', () => {
  it('sends an order confirmation to the customer when the order is confirmed', () => {
    expect(mailForEvent(confirmed)).toEqual({
      to: 'alice@demo-shop.test',
      template: 'order-confirmed',
      variables: { orderId: 'o-1', sku: 'mug-blue' },
    });
  });

  it('tells the customer the order awaits stock on a shortage', () => {
    expect(mailForEvent(shortage)).toEqual({
      to: 'bob@demo-shop.test',
      template: 'order-awaiting-stock',
      variables: { orderId: 'o-2', sku: 'mug-red' },
    });
  });

  it('tells the customer the parcel left, with its tracking number', () => {
    expect(mailForEvent({ type: 'OrderShipped', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', trackingNumber: 'TRK-1' } })).toEqual({
      to: 'alice@demo-shop.test',
      template: 'order-shipped',
      variables: { orderId: 'o-1', trackingNumber: 'TRK-1' },
    });
  });

  it('welcomes a customer who just registered, at the e-mail of the account', () => {
    expect(mailForEvent({ type: 'CustomerRegistered', payload: { customerId: 'c-1', email: 'alice@demo-shop.test', name: 'Alice' } })).toEqual({
      to: 'alice@demo-shop.test',
      template: 'welcome',
      variables: { customerId: 'c-1', name: 'Alice' },
    });
  });

  it('confirms a deletion at the e-mail the deleted account had', () => {
    expect(mailForEvent({ type: 'CustomerDeleted', payload: { customerId: 'c-1', email: 'alice@demo-shop.test' } })).toEqual({
      to: 'alice@demo-shop.test',
      template: 'account-deleted',
      variables: { customerId: 'c-1' },
    });
  });

  it.each([
    ['an unknown event type', { ...confirmed, type: 'StockReplenished' }],
    ['an account event without e-mail', { type: 'CustomerRegistered', payload: { customerId: 'c-1' } }],
    ['an event without customer', { type: 'OrderConfirmed', payload: { orderId: 'o-1' } }],
    ['something that is not an event', 'hello'],
  ])('has no mail for %s', (_label, event) => {
    expect(mailForEvent(event)).toBeUndefined();
  });
});

describe('notifying the customer of a consumed message', () => {
  it('sends the mail matching the event', async () => {
    const mailer = new RecordingMailer();

    await notifyCustomer(JSON.stringify(confirmed), mailer, new MemoryLedger());

    expect(mailer.sent.map((mail) => mail.template)).toEqual(['order-confirmed']);
  });

  it('skips a malformed message without sending anything', async () => {
    const mailer = new RecordingMailer();

    expect(await notifyCustomer('{not json', mailer, new MemoryLedger())).toBeUndefined();
    expect(mailer.sent).toEqual([]);
  });

  it('mails the customer once when the same event is delivered twice', async () => {
    const mailer = new RecordingMailer();
    const ledger = new MemoryLedger();

    await notifyCustomer(JSON.stringify(confirmed), mailer, ledger);
    const again = await notifyCustomer(JSON.stringify(confirmed), mailer, ledger);

    expect(again).toBeUndefined();
    expect(mailer.sent).toHaveLength(1);
  });

  it('still sends the shortage notice of an order already confirmed', async () => {
    const mailer = new RecordingMailer();
    const ledger = new MemoryLedger();
    const sameOrderShortage = { ...shortage, payload: { ...shortage.payload, orderId: 'o-1' } };

    await notifyCustomer(JSON.stringify(confirmed), mailer, ledger);
    await notifyCustomer(JSON.stringify(sameOrderShortage), mailer, ledger);

    expect(mailer.sent.map((mail) => mail.template)).toEqual(['order-confirmed', 'order-awaiting-stock']);
  });

  it('lets a redelivery retry a mail whose sending failed', async () => {
    const mailer = new RecordingMailer();
    const ledger = new MemoryLedger();
    mailer.failing = true;

    await expect(notifyCustomer(JSON.stringify(confirmed), mailer, ledger)).rejects.toThrow('mail provider down');
    mailer.failing = false;
    await notifyCustomer(JSON.stringify(confirmed), mailer, ledger);

    expect(mailer.sent).toHaveLength(1);
  });

  it('remembers an account mail by its customer, apart from the order mails', () => {
    expect(notificationKey({ to: 'a', template: 'welcome', variables: { customerId: 'c-1', name: 'A' } })).toBe('notified:welcome:c-1');
    expect(notificationKey({ to: 'a', template: 'order-confirmed', variables: { orderId: 'o-1', sku: 's' } })).toBe('notified:order-confirmed:o-1');
  });

  it('remembers nothing for an event it has no mail for', async () => {
    const ledger = new MemoryLedger();

    await notifyCustomer(JSON.stringify({ ...confirmed, type: 'StockReplenished' }), new RecordingMailer(), ledger);

    expect(ledger.claimed.size).toBe(0);
  });
});
