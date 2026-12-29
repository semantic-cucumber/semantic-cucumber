import { describe, expect, it } from 'vitest';
import { signatureDifferences, signatureDistance, signatureOf } from './round-trip-shape';

const HAND_WRITTEN_STATE = `Given.Fact('{customer} has an order {orderId:string} that is {status:string}')
  .applyIn(ordersDb, async (db, { customer, orderId, status }) => {
    await db.tables.orders.insert({ id: orderId, customer: customer.email, status: status as OrderRow['status'] });
  });`;

describe('the choices a definition is made of, compared with the ones its author made', () => {
  it('reads the same choices in a definition written otherwise: values named neutrally, another body, another layout', () => {
    const written = `Given.Fact(
  '{customer} has an order {value:string} that is {value2:string}',
).applyIn(ordersDb, async (db, { customer, value, value2 }) => {
  await db.tables.orders.insert({});
});`;

    expect(signatureDifferences(signatureOf(written)!, signatureOf(HAND_WRITTEN_STATE)!, [])).toEqual([]);
  });

  it('tells a slot of any actor from a slot of one type of actor: it is not the same definition', () => {
    const written = HAND_WRITTEN_STATE.replace('{customer}', '{actor}');

    expect(signatureDifferences(signatureOf(written)!, signatureOf(HAND_WRITTEN_STATE)!, ['customer'])).toEqual(['slots: actor, string, string ≠ expected customer, string, string']);
  });

  it('takes the type of actor the step names for the slot of any actor its author widened it to, the author widening it later', () => {
    const widened = HAND_WRITTEN_STATE.replace('{customer}', '{actor}');

    expect(signatureDifferences(signatureOf(HAND_WRITTEN_STATE)!, signatureOf(widened)!, ['customer'])).toEqual([]);
  });

  it('takes the slot of any actor the assistant opens a When, a Result or an AccessDenied to for the type its author narrowed it to', () => {
    const narrowed = "Then.Result('{customer} is given a token', ({ customer }) => customer.lastUseCase());";
    const opened = "Then.Result('{actor} is given a token', ({ actor }) => actor.lastUseCase());";
    const performed = "When.ActorPerforms('the {customer} signs in', ({ customer }) => customer.performs(signIn));";

    expect(signatureDifferences(signatureOf(opened)!, signatureOf(narrowed)!, ['customer'])).toEqual([]);
    expect(signatureDifferences(signatureOf(performed.replaceAll('customer', 'actor'))!, signatureOf(performed)!, ['customer'])).toEqual([]);
  });

  it('keeps apart a value of the suite written where its author wrote any actor', () => {
    const widened = HAND_WRITTEN_STATE.replace('{customer}', '{actor}');
    const written = HAND_WRITTEN_STATE.replace('{customer}', '{sku}');

    expect(signatureDifferences(signatureOf(written)!, signatureOf(widened)!, ['customer'])).toEqual(['slots: sku, string, string ≠ expected actor, string, string']);
  });

  it('tells another system applied in, another verb, or a negation', () => {
    const fact = "Then.Fact('no order is recorded').not.createdIn(ordersDb.tables.orders, immediately());";
    const written = "Then.Fact('no order is recorded').createdIn(orderAuditDb.tables.events, within('5s'));";

    expect(signatureDifferences(signatureOf(written)!, signatureOf(fact)!, [])).toEqual(['chain: createdIn orderAuditDb.tables.events ≠ expected not.createdIn ordersDb.tables.orders']);
  });

  it('leaves out how long a check waits: an answer to a question, not a way of writing', () => {
    const fact = "Then.Fact('orders announces it').sent(orderEvents.topics.orders, within('5s'));";

    expect(signatureDifferences(signatureOf(fact.replace("'5s'", "'2 seconds'"))!, signatureOf(fact)!, [])).toEqual([]);
  });

  it('tells the use case a When performs and the way it names', () => {
    const performs = "When.ActorPerforms('the {customer} sets {name:string} aside', ({ customer, name }) => customer.performs(setAside.by('byButton'), { name }));";
    const written = "When.ActorPerforms('the {customer} sets {value:string} aside', ({ customer, value }) => customer.performs(setAside, { name: value }));";

    expect(signatureDifferences(signatureOf(written)!, signatureOf(performs)!, [])).toEqual(['way performed: (none) ≠ expected byButton']);
  });

  it('tells the event a When delivers', () => {
    const received = "When.MessageReceived('shipping announces it:', (incoming, docString) => incoming.deliver(orderDelivered, docString));";

    expect(signatureDifferences(signatureOf(received.replace('orderDelivered', 'orderShipped'))!, signatureOf(received)!, [])).toEqual(['event delivered: orderShipped ≠ expected orderDelivered']);
  });
});

describe('how far a definition half written stands from the one expected', () => {
  const expected = signatureOf("Then.Fact('the order {orderId:string} is refunded').updatedIn(ordersDb.tables.orders).requested(payments.refund);")!;
  const distance = (code: string | undefined) => signatureDistance(code, expected, []);

  it('is told by nothing while nothing is written, and is none once it is the one expected', () => {
    expect(distance(undefined)).toBeUndefined();
    expect(distance("Then.Fact('the order {id:string} is refunded').requested(payments.refund).updatedIn(ordersDb.tables.orders);")).toBe(0);
  });

  it('is shorter for a part still missing than for one the expected has not', () => {
    const missing = distance("Then.Fact('the order {id:string} is refunded').updatedIn(ordersDb.tables.orders);")!;
    const beyond = distance("Then.Fact('the order {id:string} is refunded').updatedIn(ordersDb.tables.orders).createdIn(ordersDb.tables.refunds);")!;

    expect(missing).toBeGreaterThan(0);
    expect(beyond).toBeGreaterThan(missing);
  });

  it('is the longest for a declaration of something else', () => {
    expect(distance('export const refundsPage = Page.create({});')!).toBeGreaterThan(distance("Given.Fact('other').applyIn(cache);")!);
  });
});
