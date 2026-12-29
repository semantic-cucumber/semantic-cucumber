import { ActorProperty, Given, Then, When, type Named } from '../../src/index';
import { FrontHumanActor } from '../../src/runtime/actors/front-actors';
import type { MessageDelivery } from '../../src/runtime/systems/event-transport';
import type { BuiltBySemanticCucumber } from '@semantic-cucumber/system';

declare const built: BuiltBySemanticCucumber;

/**
 * Compiled, never run: the callback's object is typed from the phrase. The
 * project's generated file augments `SemanticTypes` exactly as this block does.
 */
class Customer extends FrontHumanActor {
  opensWarehouse(_id: string): void {}
}

class RegularCustomer extends Customer {
  loyaltyPoints(): number {
    return 0;
  }
}

class Merchant extends FrontHumanActor {
  opensStall(): void {}
}

declare module '../../src/runtime/steps/named-slots' {
  interface SemanticActors {
    customer: Customer;
    merchant: Merchant;
    regular: RegularCustomer;
  }
}

When.ActorPerforms('{customer} opens warehouse {warehouseId:word} after {delay:int} seconds', ({ customer, warehouseId, delay }) => {
  customer.opensWarehouse(warehouseId);
  const seconds: number = delay;
  return seconds;
});

Given.Fact("the order history of {account:(customer's|another)} account contains:").applyIn({ ...built, name: 'orderHistory' }, (_orderHistory, { account, table }) => {
  const owner: "customer's" | 'another' = account;
  return [owner, table?.hashes()];
});

// `{instant}` holds the instant it names, a Date with its bounds; `{duration}` a length only.
Given.Fact('the request was opened {openedAt:instant}').applyIn({ ...built, name: 'requests' }, (_requests, { openedAt }) => {
  const asDate: Date = openedAt;
  return [asDate, openedAt.orLater(), openedAt.written];
});

Given.Fact('an address kept for {keptFor:duration}').applyIn({ ...built, name: 'addresses' }, (_addresses, { keptFor }) => {
  const length: number = keptFor.milliseconds;
  // @ts-expect-error — a length has no date: a moment is an {instant}.
  return [length, keptFor.ago()];
});

// `{x:scope}` and `{x:resource}` hold the quoted text.
Given.Fact('the request {hash:resource} is on order {order:scope}').applyIn({ ...built, name: 'requests' }, (_requests, { hash, order }) => {
  const both: string = `${hash}@${order}`;
  return both;
});

When.MessageReceived('the warehouse {serial:word} comes online', (incoming: MessageDelivery, { serial }) => incoming.deliver({ topic: 'warehouse', name: 'WarehouseOnline' }, serial));

Then.Fact('a mail is sent to {to:word}').changedIn({ ...built, name: 'mailbox', mark: () => 0, since: () => [{ to: '' }] }, (sent, { to }) =>
  sent.some((mail) => mail.to === to),
);

// The system comes first, typed by the system passed.
const stockDb = { ...built, name: 'stock', holds: (_sku: string, _units: number) => true };
Given.Fact('the warehouse holds {units:int} unit(s) of {sku:word}').applyIn(stockDb, (db, { units, sku }) => db.holds(sku, units));

// @ts-expect-error — a callback that receives the system first: its placeholders are not there.
Given.Fact('the warehouse holds {units:int}').applyIn(stockDb, ({ units }) => units);

// The object given explicitly, for a phrase built at runtime.
const phrase: string = ['the', '{order:word}', 'exists'].join(' ');
Given.Fact<{ order: string }>(phrase).applyIn({ ...built, name: 'orders' }, (_orders, { order }) => order.length);

// @ts-expect-error — no placeholder is named `warehouse`.
When.ActorPerforms('{customer} opens warehouse {warehouseId:word}', ({ warehouse }) => warehouse);

// @ts-expect-error — `{customer}` holds the class declared for that name, and nothing it does not have.
When.ActorPerforms('{customer} opens a till', ({ customer }) => customer.opensTill());

// @ts-expect-error — `{delay:int}` holds a number.
When.ActorPerforms('{customer} waits {delay:int} seconds', ({ delay }) => delay.toUpperCase());

// @ts-expect-error — a choice holds one of its options only.
Given.Fact('the {account:(mine|another)} order history').applyIn({ ...built, name: 'orderHistory' }, (_orderHistory, { account }) => account === 'theirs');

// @ts-expect-error — no type is named `warehouseId`: write {warehouseId:word}, {warehouseId:string} or {warehouseId:text}.
When.ActorPerforms('{customer} opens warehouse {warehouseId}', () => undefined);

// @ts-expect-error — a typo of a declared type is refused as well.
When.ActorPerforms('{custmer} opens', () => undefined);

type Opens = Named<'{customer} opens {warehouseId:word}'>;
const opens: Pick<Opens, 'customer' | 'warehouseId'> = { customer: new Customer('Bob', 'customer'), warehouseId: '2001' };
void opens;

// Under a When of gestures the actor keeps what the project declares on it.
When.ActorInteractsWithUI('{customer} opens warehouse {warehouseId:word} from the menu', 'the menu', ({ customer, warehouseId }) => {
  customer.opensWarehouse(warehouseId);
  void customer.navigate(warehouseId);
}).via('the address', ({ customer }) => customer.navigate('/'));

When.ActorInteractsWithUI('the {actor} closes {warehouseId:word}', ({ actor, warehouseId, table }) => {
  void actor.navigate(warehouseId);
  void table.hashes();
});

When.ActorPerforms('the {customer} leaves', 'the menu', ({ customer }) => {
  // @ts-expect-error — a use case is played, no gesture is made beside it.
  void customer.navigate;
}).via('the address', ({ customer }) => {
  // @ts-expect-error — each way is given the same actor.
  void customer.navigate;
});

When.ActorPerforms('the {actor} leaves', ({ actor }) => {
  // @ts-expect-error — whoever the actor is.
  void actor.navigate;
});

// A property is established for the actor the phrase names, so it must accept that actor.
const runsAStall = new ActorProperty<Merchant>('runs a stall', { establish: (merchant) => merchant.opensStall() });
const hasAWarehouse = new ActorProperty<Customer>('has a warehouse', { establish: (customer) => customer.opensWarehouse('w-1') });
const hasPoints = new ActorProperty<RegularCustomer>('has points', { establish: (regular) => regular.loyaltyPoints() });
const isNamed = new ActorProperty('is named', { establish: (actor) => actor.name });

Given.ActorHasProperty('the {merchant} runs a stall', runsAStall);
Given.ActorHasProperty('the {customer} has a warehouse', hasAWarehouse);
Given.ActorHasProperty('the {regular} has a warehouse', hasAWarehouse);
Given.ActorHasProperty('the {actor} is named', isNamed);
// @ts-expect-error — the phrase names a customer, who has no stall.
Given.ActorHasProperty('the {customer} runs a stall', runsAStall);
// @ts-expect-error — not every customer is a regular one.
Given.ActorHasProperty('the {customer} has points', hasPoints);
// @ts-expect-error — `{actor}` may be any actor of the suite.
Given.ActorHasProperty('the {actor} runs a stall', runsAStall);

// Written in place, `establish` receives the actor of the phrase.
Given.ActorHasProperty('the {customer} owns a warehouse', { name: 'owns a warehouse', establish: (customer) => customer.opensWarehouse('w-1') });
// @ts-expect-error — a customer opens no stall.
Given.ActorHasProperty('the {customer} owns a stall', { name: 'owns a stall', establish: (customer) => customer.opensStall() });

// A phrase built at run time names no actor the types can read.
Given.ActorHasProperty(phrase, runsAStall);

// establish is handed what the phrase says, after the actor.
Given.ActorHasProperty('the {customer} reads in {language:string}', { name: 'language', establish: (customer, { language }) => customer.opensWarehouse(language) });
// @ts-expect-error — the phrase says no time zone.
Given.ActorHasProperty('the {customer} reads in {language:string} only', { name: 'language', establish: (_customer, { timezone }) => timezone });

const speaks = new ActorProperty<Customer, { language: string }>('a language', { establish: (customer, { language }) => customer.opensWarehouse(language) });
Given.ActorHasProperty('the {customer} speaks {language:string}', speaks);
// @ts-expect-error — the property needs a language, which this phrase does not give.
Given.ActorHasProperty('the {customer} speaks', speaks);

declare const builtPhrase: string;
Given.ActorHasProperty(builtPhrase, speaks);
