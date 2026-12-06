import { Operation, Systems } from '@semantic-cucumber/system';

export type Greeting = { recipient: string; kind: string; fields: { name: string } };

const sendGreeting = Operation.command({
  description: 'Send a greeting mail',
  match: { method: 'POST', path: '/mailer/v1/messages', body: { contains: [{ kind: 'greeting' }] } },
});

/** The mails the service sends through the mail provider, one operation per kind of mail. */
export const outbox = Systems.Mailbox.create({
  name: 'outbox',
  operations: { greeting: sendGreeting },
});
