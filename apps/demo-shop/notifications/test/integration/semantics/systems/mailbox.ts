import { Operation, Systems, type CompositeDelta } from '@semantic-cucumber/system';

export interface SentMail {
  recipient: string;
  kind: string;
  fields: Record<string, string | number>;
}

const MAIL_API_PATH = '/mailer/v1/messages';

// The baseline mapping that serves it: `all()` reads that stub's journal by its name.
export const MAIL_PROVIDER_STUB = 'mail-provider-send';

const sendOrderConfirmedMail = Operation.command({
  description: 'Send an order-confirmed mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'order-confirmed' }] } },
  stub: MAIL_PROVIDER_STUB,
});

const sendAwaitingStockMail = Operation.command({
  description: 'Send an order-awaiting-stock mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'order-awaiting-stock' }] } },
});

const sendOrderShippedMail = Operation.command({
  description: 'Send an order-shipped mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'order-shipped' }] } },
});

const sendWelcomeMail = Operation.command({
  description: 'Send a welcome mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'welcome' }] } },
});

const sendAccountDeletedMail = Operation.command({
  description: 'Send an account-deleted mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'account-deleted' }] } },
});

const sendBackInStockMail = Operation.command({
  description: 'Send a back-in-stock mail',
  match: { method: 'POST', path: MAIL_API_PATH, body: { contains: [{ kind: 'back-in-stock' }] } },
});

export function sentMails(calls: readonly { readonly body: unknown }[]): SentMail[] {
  return calls.map((call) => call.body as SentMail);
}

/** The mails about an order among those the mailbox saw, whatever their kind. */
export function mailsAbout(delta: CompositeDelta, orderId: string): SentMail[] {
  const calls = Object.values(delta.byLeaf).flat() as { readonly body: unknown }[];
  return sentMails(calls).filter((mail) => mail.fields['orderId'] === orderId);
}

/** The mails notifications sends through the external provider, one operation per kind of mail. */
export const mailbox = Systems.Mailbox.create({
  backend: 'mail',
  name: 'outbox',
  operations: {
    orderConfirmed: sendOrderConfirmedMail,
    awaitingStock: sendAwaitingStockMail,
    orderShipped: sendOrderShippedMail,
    welcome: sendWelcomeMail,
    accountDeleted: sendAccountDeletedMail,
    backInStock: sendBackInStockMail,
  },
});
