export interface Mail {
  readonly to: string;
  readonly template: 'order-confirmed' | 'order-awaiting-stock' | 'order-shipped' | 'welcome' | 'account-deleted' | 'back-in-stock';
  readonly variables: Readonly<Record<string, string | number>>;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function mailForEvent(event: unknown): Mail | undefined {
  if (typeof event !== 'object' || event === null) return undefined;
  const { type, payload } = event as { type?: unknown; payload?: Record<string, unknown> };
  if (payload === undefined) return undefined;

  if (type === 'OrderConfirmed' || type === 'StockShortage') return orderMail(type, payload);
  if (type === 'OrderShipped') return shippedMail(payload);
  if (type === 'CustomerRegistered' || type === 'CustomerDeleted') return accountMail(type, payload);
  return undefined;
}

function orderMail(type: 'OrderConfirmed' | 'StockShortage', payload: Record<string, unknown>): Mail | undefined {
  if (typeof payload['customer'] !== 'string') return undefined;
  const variables = { orderId: String(payload['orderId']), sku: String(payload['sku']) };
  return { to: payload['customer'], template: type === 'OrderConfirmed' ? 'order-confirmed' : 'order-awaiting-stock', variables };
}

function shippedMail(payload: Record<string, unknown>): Mail | undefined {
  if (typeof payload['customer'] !== 'string') return undefined;
  const variables = { orderId: String(payload['orderId']), trackingNumber: String(payload['trackingNumber']) };
  return { to: payload['customer'], template: 'order-shipped', variables };
}

// An account event names its customer by id and carries the e-mail to write to: after a deletion, the event is
// the only place that address is still known.
function accountMail(type: 'CustomerRegistered' | 'CustomerDeleted', payload: Record<string, unknown>): Mail | undefined {
  if (typeof payload['email'] !== 'string' || typeof payload['customerId'] !== 'string') return undefined;
  const customerId = payload['customerId'];
  if (type === 'CustomerDeleted') return { to: payload['email'], template: 'account-deleted', variables: { customerId } };
  return { to: payload['email'], template: 'welcome', variables: { customerId, name: String(payload['name'] ?? '') } };
}

/** The mails already sent, so that an event delivered twice mails the customer once. */
export interface NotificationLedger {
  /** Records the mail as sent; false when it already was. */
  claim(mail: Mail): Promise<boolean>;
  /** Forgets the mail, so that a redelivery can send it. */
  release(mail: Mail): Promise<void>;
}

/** What makes two mails the same notification: the template, about the same order or the same account. */
export function notificationKey(mail: Mail): string {
  return `notified:${mail.template}:${mail.variables['orderId'] ?? mail.variables['customerId']}`;
}

// Events this service has no mail for are skipped, not failed: the topic is shared
// and other consumers may rely on types notifications does not know.
// The broker delivers at least once: the mail is claimed before it is sent, and released if
// sending fails, so a redelivery retries a failed mail but never repeats a sent one.
export async function notifyCustomer(
  message: string,
  mailer: Mailer,
  ledger: NotificationLedger,
): Promise<Mail | undefined> {
  const mail = mailForEvent(parseOrUndefined(message));
  if (mail === undefined || !(await ledger.claim(mail))) return undefined;

  try {
    await mailer.send(mail);
  } catch (error) {
    await ledger.release(mail);
    throw error;
  }
  return mail;
}

function parseOrUndefined(message: string): unknown {
  try {
    return JSON.parse(message);
  } catch {
    return undefined;
  }
}
