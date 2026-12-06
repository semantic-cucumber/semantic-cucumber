import { immediately, Then, within, type Observed } from '../../src/index';
import { derived, Operation, Systems, table, together, topic } from '@semantic-cucumber/system';

/**
 * Compiled, never run: a system is declared with its name and its operations, or not at all,
 * and what `create()` returns is a system the keywords observe as a whole.
 */
const sendReceiptMail = Operation.command({
  description: 'Send a report mail',
  match: { method: 'POST', path: '/mail' },
});

class Mailbox extends Systems.Mailbox.with({ name: 'mail:outbox', operations: { report: sendReceiptMail } }) {
  recordedMails(): Promise<unknown> {
    return this.driver.recorded('mail:outbox:report');
  }
}
const mailbox = Mailbox.create();

// The declared operation and the subclass behaviour are both on the instance.
Then.Fact('a report is sent').not.sent(mailbox.report, immediately());
void mailbox.recordedMails();

// The whole system is observable, as the composite of its commands.
Then.Fact('no mail is sent').not.sent(mailbox, immediately());
Then.Fact('the API receives no command').not.requested(Systems.ExternalAPI.create({ name: 'api', operations: { report: sendReceiptMail } }), immediately());

// A mailbox without behaviour of its own is created in one line, its mails observed as sent.
const outbox = Systems.Mailbox.create({ name: 'mail:outbox', operations: { report: sendReceiptMail } });
Then.Fact('a receipt is sent').sent(outbox.report, within('5s'));
Then.Fact('the outbox sends nothing').not.sent(outbox, immediately());

// @ts-expect-error — a system without operations is not a declaration.
Systems.ExternalAPI.create({ name: 'api' });

// @ts-expect-error — nor is a mailbox without operations.
Systems.Mailbox.create({ name: 'mail:outbox' });

// @ts-expect-error — nor is one without a name.
class Nameless extends Systems.Mailbox.with({ operations: { report: sendReceiptMail } }) {}

// @ts-expect-error — an undeclared operation does not exist on the instance.
void mailbox.orderShare;

void Nameless;

// The delta of the whole system reads each command by its declared name, typed.
const findReport = Operation.query({ description: 'Find a report', match: { method: 'GET', path: '/reports' } });
const reporting = Systems.ExternalAPI.create({ name: 'reporting', operations: { report: sendReceiptMail, findReport } });
Then.Fact('a report is sent through the API').requested(reporting, (delta) => {
  // A part reads what its command reads alone: the calls, each with the request it was read from.
  const sent: readonly { readonly body: unknown; readonly request: { readonly url: string } }[] = delta.report;
  void sent;
  // @ts-expect-error — a call is no request: its url is read on its request.
  void delta.report[0]?.url;
  // @ts-expect-error — a query is the effect of nothing: it is not a part of the delta.
  void delta.findReport;
});

// The delta of a whole table reads by facet, typed by its rows; `updated` needs a key.
type SessionRow = { id: string; action: string };
const sessions = Systems.SqlDatabase.create({
  name: 'db:sessions',
  tables: { keyed: table<SessionRow>('session', { key: 'id' }), keyless: table<SessionRow>('session_log') },
});
Then.Fact('the session is closed').changedIn(sessions.tables.keyed, (delta) => {
  const created: Observed<SessionRow[]> = delta.created;
  const updated: Observed<{ before: SessionRow; after: SessionRow }[]> = delta.updated;
  void created;
  void updated;
});
Then.Fact('the session is logged').changedIn(sessions.tables.keyless, (delta) => {
  void delta.created;
  // @ts-expect-error — without a key, an update cannot be told from a removal and an insertion.
  void delta.updated;
});

// 105: an operation of a mailbox is a message, the same operation in an external API a call.
const reportingApi = Systems.ExternalAPI.create({ name: 'reporting', operations: { report: sendReceiptMail } });
Then.Fact('a report is mailed to {to:string}').sent(mailbox.report, within('5s'), (mails, { to }) => mails.should.contain({ body: { to } }));
Then.Fact('no report is mailed').not.sent(mailbox, immediately());
Then.Fact('the reporting API received a report').requested(reportingApi.report, within('5s'));
Then.Fact('the reporting API received nothing').not.requested(reportingApi, immediately());

// @ts-expect-error — a mail is a message, not a call.
Then.Fact('a report is requested').requested(mailbox.report);

// @ts-expect-error — a command of an external API is a call, not a message.
Then.Fact('a report is sent').sent(reportingApi.report);

// 105: what changed in a table is said by the verb, the table being the place; an update needs a key.
Then.Fact('the session is updated').updatedIn(sessions.tables.keyed, (updates) => {
  const read: Observed<{ before: SessionRow; after: SessionRow }[]> = updates;
  void read;
});
Then.Fact('the session is logged').createdIn(sessions.tables.keyless, (creations) => {
  const read: Observed<SessionRow[]> = creations;
  void read;
});
Then.Fact('the session is deleted').removedFrom(sessions.tables.keyed, within('2s'), (removals) => removals.length);
Then.Fact('no session is logged').not.createdIn(sessions.tables.keyless, immediately());
Then.Fact('no session is deleted').not.removedFrom(sessions.tables.keyed, immediately());

// @ts-expect-error — without a key, an update cannot be told from a removal and an insertion.
Then.Fact('the log is updated').updatedIn(sessions.tables.keyless, () => undefined);

// @ts-expect-error — the place is the table: its facet is already what changed.
Then.Fact('the session is logged again').createdIn(sessions.tables.keyless.created, () => undefined);

// @ts-expect-error — a mail is not stored.
Then.Fact('a report is stored').createdIn(mailbox, () => undefined);

// 105: a whole made of messages is read as one, at the type as at runtime; parts of different families are not.
const bus = Systems.MessageBus.create({ name: 'bus:orders', topics: { orders: topic('orders'), audit: topic('audit') } });
Then.Fact('an order event is announced').sent(derived(together('announced', bus.topics.orders, bus.topics.audit), 'announced', (delta) => delta), () => undefined);

// @ts-expect-error — a call and a message are no single family.
Then.Fact('nothing leaves').not.sent(together('the outside world', reportingApi, mailbox), immediately());
