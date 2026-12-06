import { Browser, Given, immediately, Then, throughout, When, within, type RecordedRequest } from '../../src/index';
import type { AssertMarker } from '../../src/runtime/fact-checks/row-match';

/**
 * Compiled, never run: one head per phrase, its body chained.
 */
interface OrderRow {
  readonly id: string;
  readonly status: string;
}

const created = { name: 'db:orders.created', form: 'state' as const, mark: async () => [] as OrderRow[], since: async () => [] as OrderRow[] };
const published = { name: 'bus:orders', form: 'journal' as const, mark: async () => 0, since: async () => [] as { type: string }[] };
const ordersDb = { name: 'db:orders', statusOf: (_id: string) => 'PLACED' };
const summary = { name: 'dom:checkout::summary', form: 'state' as const, readsPresent: true as const, mark: async () => null, since: async () => [] as { total: string }[] };
const addAddress = {
  name: 'customers:addAddress',
  description: 'Grant an access',
  semanticFamily: 'call' as const,
  form: 'journal' as const,
  mark: async () => ({ at: 0 }),
  since: async () => [] as RecordedRequest[],
  callOf: (request: RecordedRequest) => ({ path: { orderId: '' }, query: {}, body: request.body, request }),
};

// Each check receives what its verb reads, typed, then the named object.
Then.Fact('the order {orderId:string} is placed')
  .changedIn(created, (rows, { orderId }) => rows.some((row) => row.id === orderId))
  .changedIn(published, within('5s'), (events) => events.length)
  .holdsIn(ordersDb, (db, { orderId }) => db.statusOf(orderId), (status) => status.should.equal('PLACED'))
  .forLegacyScenarios(() => undefined);

Then.Fact('access to order {orderId:string} is granted').requested(addAddress, within('5s'), (calls, { orderId }) => calls.should.contain({ path: { orderId } }));
Then.Fact('the order {orderId:string} is refunded').requested(addAddress);
Then.Fact('nothing is announced').not.changedIn(published, throughout('3s'));
Then.Fact('no order is created').not.changedIn(created, immediately());
Then.Fact('no order {orderId:string} is created').not.changedIn(created, immediately(), (rows, { orderId }) => rows.filter((row) => row.id === orderId));
Then.Fact('the summary shows {total:string}').shown(summary, within('2s'), (rows, { total }) => rows.some((row) => row.total === total));
Then.Fact('the summary is shown').shown(summary, within('2s'));
Then.Fact('the following order is recorded:').changedIn(created, (rows, { table }) => rows.should.contain(table));
Then.Fact('an order is recorded').changedIn(created);
Then.Fact('slow', { timeout: 60_000 }).holdsIn(ordersDb, (db) => db.statusOf('o-1'), (status) => status.should.equal('PLACED'));

// @ts-expect-error — a placeholder the phrase does not declare.
Then.Fact('the order {orderId:string} is placed').holdsIn(ordersDb, (db, { sku }) => db.statusOf(sku), (status) => status.should.equal('PLACED'));

// A system read first: the check receives what the reading returned, a promise once kept, each part bearing should.
Then.Fact('the order {orderId:string} is {status:string}')
  .holdsIn(ordersDb, (db, { orderId }) => db.statusOf(orderId), (read, { status }) => read.should.equal(status))
  .holdsIn(
    ordersDb,
    within('5s'),
    async (db, { orderId }) => [{ id: orderId, status: await db.statusOf(orderId) }],
    (orders, { status }) => orders.where({ status }).should.haveCount(1),
  );

// @ts-expect-error — the reading returns nothing: no check of a list is its own.
Then.Fact('the order is placed').holdsIn(ordersDb, (db) => void db.statusOf('o-1'), (read) => read.should.contain('PLACED'));

// @ts-expect-error — a system takes its reading, then the check of what was read: one function alone is neither.
Then.Fact('the order is placed').holdsIn(ordersDb, (db) => db.statusOf('o-1'));

// @ts-expect-error — the library reads what the browser keeps itself: its check takes one callback.
Then.Fact('the cart holds a line').holdsIn(keptCart, (lines) => lines, (lines) => lines);

// @ts-expect-error — the library reads what a page shows itself: its check takes one callback.
Then.Fact('the summary is shown').holdsIn(summary, (rows) => rows, (rows) => rows);

// @ts-expect-error — an absence read too early goes green: when to read it is always written.
Then.Fact('no order is created').not.changedIn(created);

// @ts-expect-error — a presence held over a window fails at the first round if the effect is not there yet.
Then.Fact('the order is announced').changedIn(published, throughout('3s'), (events) => events.length);

// @ts-expect-error — an absence holds over a window: within would pass at the first round.
Then.Fact('nothing is announced').not.changedIn(published, within('3s'));

// @ts-expect-error — a snapshot freezes nothing at the mark: nothing it shows can be said to have changed.
Then.Fact('the summary appears').changedIn(summary, () => undefined);

// @ts-expect-error — nor be said unchanged.
Then.Fact('the summary stays').not.changedIn(summary, immediately());

// @ts-expect-error — a Given sets a fact, and only a Then checks one.
Given.Fact('the summary is written').changedIn(summary);

// The default way of an act in its head, its variants chained by .via.
When.ActorPerforms('{actor} orders', ({ actor }) => actor);
When.ActorPerforms('{actor} opens the board', 'the URL', ({ actor }) => actor)
  .via('the tab', ({ actor }) => actor)
  .forLegacyScenarios(() => undefined);

// @ts-expect-error — the default way is single: it goes in the head, not behind it.
When.ActorPerforms('{actor} orders').way(({ actor }) => actor);

// The verb follows the semantic family of the target: what it receives is typed by the target.
const placeOrder = {
  name: 'orders:placeOrder',
  description: 'Place an order',
  semanticFamily: 'call' as const,
  form: 'journal' as const,
  mark: async () => ({ at: 0 }),
  since: async () => [] as RecordedRequest[],
  callOf: (request: RecordedRequest) => ({ path: { orderId: '' }, query: {}, body: request.body, request }),
};
const ordersTopic = { name: 'bus:orders', semanticFamily: 'message' as const, form: 'journal' as const, mark: async () => 0, since: async () => [] as { type: string }[] };
const caughtToasts = { name: 'dom:layout::toasts', semanticFamily: 'shown' as const, form: 'journal' as const, mark: async () => 0, since: async () => [] as { text: string }[] };
const storedOrders = { name: 'db:orders.created', semanticFamily: 'stored' as const, form: 'state' as const, mark: async () => [] as OrderRow[], since: async () => [] as OrderRow[] };
const shownSummary = {
  name: 'dom:checkout::summary',
  semanticFamily: 'state' as const,
  form: 'state' as const,
  readsPresent: true as const,
  mark: async () => null,
  since: async () => [] as { total: string }[],
};

Then.Fact('orders received the order {orderId:string}').requested(placeOrder, within('5s'), (calls, { orderId }) => calls.should.allMatch({ path: { orderId } }));
Then.Fact('orders received a gift-wrapped order').requested(placeOrder, within('5s'), (calls) => calls.should.contain({ body: { giftWrap: true } }));
Then.Fact('orders were asked for {orderId:string} once').requested(placeOrder, (calls, { orderId }) => calls.where({ path: { orderId } }).should.haveCount(1));
Then.Fact('orders received nothing').not.requested(placeOrder, immediately());
Then.Fact('the order is announced').sent(ordersTopic, within('5s'), (messages) => messages.some((message) => message.type === 'OrderPlaced'));
Then.Fact('nothing is announced').not.sent(ordersTopic, throughout('3s'));
Then.Fact('a toast reads {text:string}').appears(caughtToasts, within('5s'), (shown, { text }) => shown.some((toast) => toast.text === text));
Then.Fact('no toast is shown').not.appears(caughtToasts, throughout('3s'));
Then.Fact('a toast is still shown').shown(caughtToasts, (shown) => shown.length > 0);

// Something new on screen: a journal's entries, or the occurrences an element shows that it did not at the start.
Then.Fact('a toast reads {text:string}').appears(caughtToasts, within('5s'), (shown, { text }) => shown.some((toast) => toast.text === text));
Then.Fact('a line joins the summary').appears(shownSummary, (rows) => rows.some((row) => row.total === '12'));
Then.Fact('the summary appears').appears(shownSummary);

// An absence is the verb under .not, with the parameters of an absence.
Then.Fact('no toast is shown').not.appears(caughtToasts, throughout('3s'), (shown) => shown.filter((toast) => toast.text === 'Error'));
Then.Fact('orders received nothing').not.requested(placeOrder, immediately());
Then.Fact('nothing is announced').not.sent(ordersTopic, throughout('3s'));
Then.Fact('nothing is announced, but a toast').not.sent(ordersTopic, immediately()).appears(caughtToasts);

// What was shown when the When began, gone at the check; under .not, still there.
Then.Fact('the toast is dismissed').disappears(caughtToasts, within('5s'));
Then.Fact('a line leaves the summary').disappears(shownSummary, (rows) => rows.some((row) => row.total === '12'));
Then.Fact('the summary stays').not.disappears(shownSummary, throughout('3s'));

// @ts-expect-error — the absence of a disappearance says when to read it.
Then.Fact('the summary stays').not.disappears(shownSummary);

// @ts-expect-error — an absence says when to read it.
Then.Fact('no toast is shown').not.appears(caughtToasts);

// @ts-expect-error — within would pass an absence at the first round.
Then.Fact('no toast is shown').not.appears(caughtToasts, within('3s'));

// @ts-expect-error — a call does not appear on screen.
Then.Fact('orders appear').appears(placeOrder);

// @ts-expect-error — what the application stored is read by .changedIn.
Then.Fact('an order is recorded').requested(storedOrders, () => undefined);

// @ts-expect-error — a call is not a message.
Then.Fact('an order is sent').sent(placeOrder, () => undefined);

// What the page shows at the check: a state, read again under within, held under throughout.
Then.Fact('the summary is shown').shown(shownSummary);
Then.Fact('the summary shows {total:string}').shown(shownSummary, within('2s'), (rows, { total }) => rows.some((row) => row.total === total));
Then.Fact('the summary stays shown').shown(shownSummary, throughout('3s'));
// @ts-expect-error — `.shown` says the element is visible, `.not.shown` that it is not: no marker repeats the verb.
Then.Fact('the summary stays shown').shown(shownSummary, throughout('3s'), { assertion: 'visible' } as AssertMarker);
Then.Fact('the summary is not shown').not.shown(shownSummary);
Then.Fact('the summary is not shown in time').not.shown(shownSummary, within('2s'));

// @ts-expect-error — what is not shown has nothing to check.
Then.Fact('the summary is not shown').not.shown(shownSummary, () => undefined);

// @ts-expect-error — an absence says when to read it.
Then.Fact('orders received nothing').not.requested(placeOrder);

// @ts-expect-error — within would pass an absence at the first round.
Then.Fact('nothing is announced').not.sent(ordersTopic, within('3s'));

// What changed in a table is said by the verb, the table being the place.
const orderFacet = { semanticFamily: 'stored' as const, form: 'state' as const, mark: async () => [] as OrderRow[] };
const ordersTable = {
  name: 'db:orders',
  semanticFamily: 'stored' as const,
  form: 'state' as const,
  mark: async () => [] as OrderRow[],
  since: async () => ({ byLeaf: {} }),
  created: { ...orderFacet, name: 'db:orders.created', since: async () => [] as OrderRow[] },
  updated: { ...orderFacet, name: 'db:orders.updated', since: async () => [] as { before: OrderRow; after: OrderRow }[] },
  removed: { ...orderFacet, name: 'db:orders.removed', since: async () => [] as OrderRow[] },
};

Then.Fact('the order {orderId:string} is cancelled').updatedIn(ordersTable, (updates, { orderId }) => updates.some((update) => update.after.id === orderId));
Then.Fact('an order is recorded').createdIn(ordersTable, within('2s'), (rows) => rows.some((row) => row.status === 'PLACED'));
Then.Fact('the order is deleted').removedFrom(ordersTable, (rows, { docString }) => rows.should.contain(docString));
Then.Fact('no order is placed').not.createdIn(ordersTable, immediately());

// @ts-expect-error — what was published is a message.
Then.Fact('an order is recorded').createdIn(ordersTopic, () => undefined);

// @ts-expect-error — an absence says when to read it.
Then.Fact('no order is placed').not.createdIn(ordersTable);

// The former writings no longer compile.

// @ts-expect-error — a call is .requested.
Then.Fact('an order is placed').changedIn(placeOrder, () => undefined);

// @ts-expect-error — a message is .not.sent.
Then.Fact('nothing is announced').not.changedIn(ordersTopic, immediately());

// @ts-expect-error — .requestedIn is retired.
Then.Fact('orders received an order').requestedIn(placeOrder);

// What the browser keeps under a key: read as it stands, or compared with its mark, the callback handed its value either way.
interface KeptLine {
  readonly sku: string;
  readonly quantity: number;
}
declare const keptCart: import('@semantic-cucumber/system').StorageKey<KeptLine[]>;
declare const keptNotes: import('@semantic-cucumber/system').IndexedDbStore<{ id: string }>;

declare const keptOffer: import('@semantic-cucumber/system').StorageKey<string>;

Then.Fact('the browser keeps {quantity:int} {sku:string} in the cart').holdsIn(keptCart, within('5s'), (lines, { quantity, sku }) => lines.should.contain({ sku, quantity }));
Then.Fact('the cart holds {sku:string}').holdsIn(keptCart, (lines, { sku }) => lines.where({ sku }).should.haveCount(1));
Then.Fact('{sku:string} is added to the cart').changedIn(keptCart, within('5s'), (lines, { sku }) => lines.map((line) => line.sku).should.contain(sku));
Then.Fact('the cart is forgotten').changedIn(keptCart, (lines) => lines.should.beAbsent());
Then.Fact('the offer is closed').holdsIn(keptOffer, (offer) => offer.should.equal('closed')).holdsIn(keptOffer, (offer) => offer.should.match(/^closed/));
Then.Fact('the offer is forgotten').holdsIn(keptOffer, throughout('2s'), (offer) => offer.should.beAbsent());
Then.Fact('the cart is written').changedIn(keptCart).changedIn(keptCart, within('5s'));
Then.Fact('a note is kept').changedIn(keptNotes, (notes) => notes.should.contain({ id: 'n-1' }));
Then.Fact('the cart is left as it was').not.changedIn(keptCart, immediately()).not.changedIn(keptNotes, throughout('3s'));

// @ts-expect-error — a selection of what is kept is there: only the whole can be absent.
Then.Fact('the cart holds no lamp').holdsIn(keptCart, (lines) => lines.where({ sku: 'desk-lamp' }).should.beAbsent());

// @ts-expect-error — a store of a database always reads a list, empty when nothing is kept.
Then.Fact('no note is kept').holdsIn(keptNotes, (notes) => notes.should.beAbsent());

// @ts-expect-error — a text is kept there: the checks of a list are not its own.
Then.Fact('the offer is closed').holdsIn(keptOffer, (offer) => offer.should.contain('closed'));

// What the browser reads now, its route or its cookies: a list observed.
Then.Fact('a session cookie is set').holdsIn(Browser.cookies, within('5s'), (cookies) => cookies.should.contain({ name: 'session' }));
Then.Fact('no session cookie is set').holdsIn(Browser.cookies, (cookies) => cookies.where({ name: 'session' }).should.beEmpty());

// What an assistant writes for an absence, before its author says which rows: it compiles as it stands.
Then.Fact('the cookie {name:string} is gone').holdsIn(Browser.cookies, (cookies, { name }) => cookies.where({  }).should.beEmpty());
Then.Fact('the route is not {path:string}').holdsIn(Browser.route, (route, { path }) => route.where({  }).should.beEmpty());
Then.Fact('the entry {name:string} is gone').holdsIn(Browser.storage, (storage, { name }) => storage.where({  }).should.beEmpty());
Then.Fact('the note {title:string} is not kept').holdsIn(keptNotes, (notes, { title }) => notes.where({  }).should.beEmpty());

// @ts-expect-error — a key keeps one value: nothing of its change can be set aside.
Then.Fact('the cart is left as it was').not.changedIn(keptCart, immediately(), (lines) => lines);

// @ts-expect-error — an absence says when to read it.
Then.Fact('the cart is left as it was').not.changedIn(keptCart);

// @ts-expect-error — a key changes as a whole: the kinds of change are those of a table.
Then.Fact('a line is added to the cart').createdIn(keptCart);
