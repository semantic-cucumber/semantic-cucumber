import {
  immediately,
  now,
  throughout,
  When,
  within,
  type Attachment,
  type CompositeDelta,
  type DataTable,
  type Duration,
  type ExpectedRow,
  type ExpectedTable,
  type Instant,
  type InstantBound,
  type Legacy,
  type LegacyCode,
  type Named,
  type NamedPartsDelta,
  type Observed,
  type ReceivedCall,
  type RecordedRequest,
  type Throughout,
  type Ways,
  type Within,
} from '../../src/index';
import type { JournalObservable } from '@semantic-cucumber/system';
import type { Same } from './same';

/** Compiled, never run: what a callback is given and what it compares with, as a helper of a project names them. */
export const attachments: Same<Attachment['table'], DataTable> = true;
declare const attachment: Attachment;
// @ts-expect-error — the Gherkin attaches a table or a text.
void attachment.file;
type Cart = Named<'a cart of {quantity:int} {sku:word}'>;
export const slotsAreNamed: Same<Pick<Cart, 'quantity' | 'sku'>, { quantity: number; sku: string }> = true;

export const row: ExpectedRow = { sku: 'mug', quantity: '2' };
// @ts-expect-error — a cell is a text, read towards the type observed.
export const numericCell: ExpectedRow = { quantity: 2 };
export const table: ExpectedTable = { hashes: () => [row] };
// @ts-expect-error — a table gives its rows by the name of their columns.
export const bareRows: ExpectedTable = [row];
declare const orders: Observed<readonly { sku: string }[]>;
orders.should.contain(table);

const ways = When.ActorPerforms('the {actor} opens the cart', 'the address', ({ actor }) => actor.name);
const longer: Ways<(slots: { quantity: number }) => unknown> = null as never;
longer.via('the menu', ({ quantity }) => quantity).via('the shortcut', () => undefined).forLegacyScenarios(() => undefined);
// @ts-expect-error — a way is given what the phrase names.
longer.via('the menu', ({ sku }) => sku);
// @ts-expect-error — another way has a name.
ways.via(() => undefined);
const formerBody: LegacyCode = function (this: { cart: string }, sku: string) {
  return this.cart + sku;
};
// @ts-expect-error — the former body of a step is a function.
export const formerBodyByName: LegacyCode = 'openCart';
export const legacyTakesItsFormerBody: Same<Parameters<Legacy['forLegacyScenarios']>, [code: LegacyCode]> = true;
declare const legacy: Legacy;
legacy.forLegacyScenarios(formerBody);
// @ts-expect-error — the former body closes the declaration.
legacy.forLegacyScenarios(formerBody).via('the menu', () => undefined);

declare const keptFor: Duration;
export const length: number = keptFor.milliseconds;
// @ts-expect-error — a length is no date.
export const lengthAsDate: Date = keptFor;
export const nowIsAnInstant: Same<ReturnType<typeof now>, Instant> = true;
declare const placedAt: Instant;
export const asDate: Date = placedAt;
export const bound: InstantBound = placedAt.orLater();
// @ts-expect-error — a bound is a rule, never a date a system could write.
export const boundAsDate: Date = bound;
// @ts-expect-error — an instant says its words: a plain date has none.
export const plainDate: Instant = new Date();

export const budget: Same<ReturnType<typeof within>, Within> = true;
export const window: Same<ReturnType<typeof throughout>, Throughout> = true;
declare const presence: Within;
declare const absence: Throughout;
export const retriedFor: number = presence.retryFor;
export const heldFor: number = absence.holdFor;
// @ts-expect-error — a budget retries until it holds, and holds nothing over a window.
export const budgetAsWindow: Throughout = presence;
// @ts-expect-error — and a window is no budget.
export const windowAsBudget: Within = absence;
// @ts-expect-error — a reading made at once has no budget.
export const atOnceAsBudget: Within = immediately();

declare const call: ReceivedCall<'orderId', 'format'>;
export const orderId: string = call.params.orderId;
export const format: string | undefined = call.query.format;
export const recorded: RecordedRequest = call.request;
export const receivedAt: string = recorded.url;
// @ts-expect-error — a call has the parameters its route declares.
void call.params.sku;
// @ts-expect-error — a request is a call to an address: what its route names is read on the call.
void recorded.path;

declare const delta: CompositeDelta;
export const byLeaf: Readonly<Record<string, unknown>> = delta.byLeaf;
// @ts-expect-error — the parts of a whole are read by the name of their leaf, unless they are named.
void delta.created;
declare const named: NamedPartsDelta<{ report: JournalObservable<{ subject: string }> }>;
export const reports: readonly { subject: string }[] = named.report;
// @ts-expect-error — a part the whole does not declare.
void named.invoice;
