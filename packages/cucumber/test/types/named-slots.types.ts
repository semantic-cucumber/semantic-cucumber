import { Given, Then, When, type Named } from '../../src/index';
import { Actor } from '../../src/runtime/actors/actor';
import type { IncomingEvent } from '../../src/runtime/systems/event-transport';

/**
 * Compiled, never run: the callback's object is typed from the phrase. The
 * project's generated file augments `SemanticTypes` exactly as this block does.
 */
class Customer extends Actor {
  opensWarehouse(_id: string): void {}
}

declare module '../../src/runtime/steps/named-slots' {
  interface SemanticActors {
    customer: Customer;
  }
}

When.ActorPerforms('{customer} opens warehouse {warehouseId:word} after {delay:int} seconds', ({ customer, warehouseId, delay }) => {
  customer.opensWarehouse(warehouseId);
  const seconds: number = delay;
  return seconds;
});

Given.Fact("the order history of {account:(customer's|another)} account contains:").applyIn({ name: 'orderHistory' }, (_orderHistory, { account, table }) => {
  const owner: "customer's" | 'another' = account;
  return [owner, table?.hashes()];
});

// `{instant}` holds the instant it names, a Date with its bounds; `{duration}` a length only.
Given.Fact('the request was opened {openedAt:instant}').applyIn({ name: 'requests' }, (_requests, { openedAt }) => {
  const asDate: Date = openedAt;
  return [asDate, openedAt.orLater(), openedAt.written];
});

Given.Fact('an address kept for {keptFor:duration}').applyIn({ name: 'addresses' }, (_addresses, { keptFor }) => {
  const length: number = keptFor.milliseconds;
  // @ts-expect-error — a length has no date: a moment is an {instant}.
  return [length, keptFor.ago()];
});

// `{x:scope}` and `{x:resource}` hold the quoted text.
Given.Fact('the request {hash:resource} is on order {order:scope}').applyIn({ name: 'requests' }, (_requests, { hash, order }) => {
  const both: string = `${hash}@${order}`;
  return both;
});

When.EventReceived('the warehouse {serial:word} comes online', (incoming: IncomingEvent, { serial }) => incoming.deliver({ topic: 'warehouse', event: 'WarehouseOnline' }, serial));

Then.Fact('a mail is sent to {to:word}').changedIn({ name: 'mailbox', mark: () => 0, since: () => [{ to: '' }] }, (sent, { to }) =>
  sent.some((mail) => mail.to === to),
);

// The system comes first, typed by the system passed.
const stockDb = { name: 'stock', holds: (_sku: string, _units: number) => true };
Given.Fact('the warehouse holds {units:int} unit(s) of {sku:word}').applyIn(stockDb, (db, { units, sku }) => db.holds(sku, units));

// @ts-expect-error — a callback that receives the system first: its placeholders are not there.
Given.Fact('the warehouse holds {units:int}').applyIn(stockDb, ({ units }) => units);

// The object given explicitly, for a phrase built at runtime.
const phrase: string = ['the', '{order:word}', 'exists'].join(' ');
Given.Fact<{ order: string }>(phrase).applyIn({ name: 'orders' }, (_orders, { order }) => order.length);

// @ts-expect-error — no placeholder is named `warehouse`.
When.ActorPerforms('{customer} opens warehouse {warehouseId:word}', ({ warehouse }) => warehouse);

// @ts-expect-error — `{delay:int}` holds a number.
When.ActorPerforms('{customer} waits {delay:int} seconds', ({ delay }) => delay.toUpperCase());

// @ts-expect-error — a choice holds one of its options only.
Given.Fact('the {account:(mine|another)} order history').applyIn({ name: 'orderHistory' }, (_orderHistory, { account }) => account === 'theirs');

// @ts-expect-error — no type is named `warehouseId`: write {warehouseId:word}, {warehouseId:string} or {warehouseId:text}.
When.ActorPerforms('{customer} opens warehouse {warehouseId}', () => undefined);

// @ts-expect-error — a typo of a declared type is refused as well.
When.ActorPerforms('{custmer} opens', () => undefined);

type Opens = Named<'{customer} opens {warehouseId:word}'>;
const opens: Pick<Opens, 'customer' | 'warehouseId'> = { customer: new Customer('Bob', 'customer'), warehouseId: '2001' };
void opens;
