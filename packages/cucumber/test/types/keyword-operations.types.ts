import { Given, immediately, Then, When, within, type RecordedRequest } from '../../src/index';
import type { ReceivedCall } from '@semantic-cucumber/system';
import type { ComparedAsCall } from '@semantic-cucumber/system/internal';
import type { BuiltBySemanticCucumber } from '@semantic-cucumber/system';

declare const built: BuiltBySemanticCucumber;

/**
 * Compiled, never run: each keyword offers only the operations idiomatic under it.
 */
Given.Fact('the warehouse is empty').applyIn({ ...built, name: 'stock' }, () => undefined);
Then.Fact('the warehouse is empty').holdsIn({ ...built, name: 'stock', family: 'database' as const }, (stock) => stock.name, (name) => name.should.equal('stock'));
When.ActorPerforms('{actor} orders', () => undefined);

// @ts-expect-error — a Then observes, it does not act.
Then.ActorPerforms('{actor} orders', () => undefined);

// @ts-expect-error — a When makes something happen, it does not set a state.
When.State('the warehouse is empty', { name: 'stock' }, () => undefined);

// @ts-expect-error — a Given sets the scene, it does not observe an effect.
Given.SideEffect('no mail is sent', { name: 'mailbox', mark: () => 0, since: () => [] });

// @ts-expect-error — the scene is an established state, not a replayed event.
Given.MessageReceived('the order received its confirmation', () => undefined);

// A setup fact in several systems: each facet receives its own system, typed, then the named object.
const sessions = { ...built, name: 'sessions', seedClosed: (_id: string) => undefined };
Given.Fact('a closed session {sessionId:string}')
  .applyIn(sessions, (db, { sessionId }) => db.seedClosed(sessionId))
  .applyIn({ ...built, name: 'customers' }, (_accounts, { sessionId }) => sessionId.length)
  .forLegacyScenarios(() => undefined);
Given.ResourceInScope('the requests of another account', 'another account').applyIn(sessions, () => ['r-1']);

// @ts-expect-error — a resource names its systems by .applyIn, never in 2nd position.
Given.ResourceInScope('the requests of another account', sessions, 'another account', () => ['r-1']);

// @ts-expect-error — a placeholder the phrase does not declare.
Given.Fact('a closed session {sessionId:string}').applyIn(sessions, (_db, { orderId }) => orderId);

// @ts-expect-error — a Then checks one system: two checks are two Then.
Then.State('the session is closed').applyIn(sessions, () => undefined);

// Cucumber's options 2nd on every phrase that runs a callback; the time budget right after what it measures.
const slow = { timeout: 60_000 };
const mailbox = { ...built, name: 'mailbox', mark: () => 0, since: () => ['a@x'] };
const addAddressObservable = { ...built,
  name: 'customers:addAddress',
  description: 'Grant an access',
  semanticFamily: 'call' as const,
  form: 'journal' as const,
  mark: async () => ({ at: 0 }),
  since: async () => [] as RecordedRequest[],
};
const addAddress = addAddressObservable as typeof addAddressObservable & ComparedAsCall<ReceivedCall<'orderId'>>;
Given.ActorHasAccessToScope('{actor} reaches the head office', slow, 'the head office', () => undefined);
Given.ActorHasRoles('{actor} with an unconfirmed email', slow, ['emailUnconfirmed'], () => undefined);
Given.ActorHasInvalidCredentials('{actor} session has expired', slow, 'expired session', () => undefined);
When.ActorPerforms('{actor} orders', slow, 'by default', ({ actor }) => actor);
When.MessageReceived('a shortage is announced', slow, (broker) => broker);
Then.HttpStatus('{actor} receives {status:int}', slow);
Given.Fact('the warehouse is empty', slow).applyIn({ ...built, name: 'stock' }, () => undefined);
Then.Fact('a mail is sent', slow).changedIn(mailbox, within('2s'), (mails) => mails.length);
Then.Fact('no mail is sent').not.changedIn(mailbox, immediately());
Then.Fact('the grant of {orderId:string} is requested', slow).requested(addAddress, within('5s'), (calls, { orderId }) => calls.should.contain({ params: { orderId } }));
Then.UI.RouteIs('the customer lands on {string}', within('5s')).forLegacyScenarios(() => undefined);

// @ts-expect-error — the budget follows the system it measures, before the expectation.
Then.Fact('a mail is sent').changedIn(mailbox, (mails) => mails.length, within('2s'));

// @ts-expect-error — Cucumber's options go in the head, never among the expectations.
Then.Fact('the grant of {orderId:string} is requested').requested(addAddress, slow, (calls: unknown[]) => calls);

// @ts-expect-error — retired: Then.Fact('…').changedIn(…).
Then.SideEffect('no mail is sent', mailbox, () => undefined);
// @ts-expect-error — retired: Then.Fact('…').holdsIn(…).
Then.State('the warehouse is empty', { name: 'stock' }, () => undefined);
// @ts-expect-error — retired: Then.Fact('…').requestedIn(…).
Then.OperationRequested('the grant of {orderId:string} is requested', addAddress, () => undefined);
// @ts-expect-error — the systems of a Given.Fact come by .applyIn.
Given.Fact('the warehouse is empty', { name: 'stock' }, () => undefined);

When.ActorInteractsWithUI('{actor} opens the menu', () => undefined);

// @ts-expect-error — a Given sets the scene, it makes no gesture.
Given.ActorInteractsWithUI('{actor} opens the menu', () => undefined);

// @ts-expect-error — a Then observes, it makes no gesture.
Then.ActorInteractsWithUI('{actor} opens the menu', () => undefined);

// @ts-expect-error — a fact is applied in a system the library built.
Given.Fact('the sessions are closed').applyIn({ name: 'sessions' }, () => undefined);
