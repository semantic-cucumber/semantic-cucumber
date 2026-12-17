import { describe, expect, it } from 'vitest';
import { assertionEvidence } from '../../../src/runtime/fact-checks/assertion-evidence';
import { entriesRead } from '../../../src/runtime/fact-checks/entries-read';
import type { CollectionVocabulary, ObjectVocabulary } from '../../../src/runtime/observed-values/vocabulary';
import { madeByTheLibrary } from '../../../src/runtime/steps/semantic-operations/callbacks';
import { takingHandedOverThenNamed, takingKeptThenNamed, takingObservedThenNamed } from '../../../src/runtime/steps/semantic-operations/observed-callback';
import type { StepInput } from '../../../src/runtime/steps/phrase-step';

interface Order {
  id: string;
  sku: string;
  status: string;
}
type Seen<T> = T & { readonly should: ObjectVocabulary<T> };
type SeenAll<T> = Seen<T>[] & { readonly should: CollectionVocabulary<T>; where(expected: Partial<T>): SeenAll<T> };

const someOrders = (): Order[] => [
  { id: 'o-1', sku: 'MUG-01', status: 'PAID' },
  { id: 'o-2', sku: 'LAMP-03', status: 'PAID' },
  { id: 'o-3', sku: 'MUG-01', status: 'CANCELLED' },
];
const said = (values: Record<string, unknown>): StepInput => ({ values }) as StepInput;

function playing(callback: (orders: SeenAll<Order>, named: Record<string, unknown>) => unknown, read: unknown = someOrders()): Promise<unknown> {
  const code = takingObservedThenNamed(callback as never, 'db:orders.created');
  return Promise.resolve(code.call(undefined, read, said({ sku: 'MUG-01' })));
}

describe('the callback of a check, given what its Then read', () => {
  it('receives it with should on the collection and on each element, then what the step says by name', async () => {
    let named: unknown;

    await playing((orders, said) => {
      named = said;
      orders.should.haveCount(3);
      orders[0]!.should.match({ sku: 'MUG-01' });
    });

    expect(named).toEqual({ sku: 'MUG-01' });
  });

  it('fails as its check does, naming what was read by its system', async () => {
    await expect(playing((orders) => orders.where({ status: 'PAID' }).should.haveCount(3))).rejects.toThrow(
      "should.haveCount failed on db:orders.created, .where({ status: 'PAID' }). Expected 3 element(s)",
    );
  });

  it('reads again at each round, a check on what an earlier round read being refused', async () => {
    const kept: SeenAll<Order>[] = [];
    const code = takingObservedThenNamed(((orders: SeenAll<Order>) => {
      kept.push(orders);
      kept[0]!.should.haveCount(3);
    }) as never, 'db:orders.created');

    await code.call(undefined, someOrders(), said({}));

    await expect(code.call(undefined, someOrders(), said({}))).rejects.toThrow('which was not observed in this Then. It was read at another attempt');
  });

  it('gives back what the callback returned', async () => {
    const returned = await playing((orders) => {
      orders.should.haveCount(3);
      return 'kept';
    });

    expect(returned).toBe('kept');
  });

  it('hands over as it is a reading that is neither an array nor a plain object', async () => {
    const read = new Map([['o-1', 'PAID']]);
    let handed: unknown;
    const code = takingObservedThenNamed(((statuses: unknown) => void (handed = statuses)) as never, 'cache:statuses');

    await code.call(undefined, read, said({}));

    expect(handed).toBe(read);
  });

  it('hands over as it is a reading that is no object', async () => {
    let handed: unknown = 'not called';
    const code = takingObservedThenNamed(((nothing: unknown) => void (handed = nothing)) as never, 'browser:route');

    await code.call(undefined, undefined, said({}));

    expect(handed).toBeUndefined();
  });
});

describe('a callback that verifies nothing of what it was handed', () => {
  const NOTHING_VERIFIED = 'was observed, and nothing was verified. Call .should on what was observed, or remove the callback to check the presence alone.';

  it('fails on what a verb read, where it would pass whatever was read', async () => {
    await expect(playing(() => undefined)).rejects.toThrow(`db:orders.created ${NOTHING_VERIFIED}`);
    await expect(playing((orders) => orders.where({ status: 'PAID' }))).rejects.toThrow(`db:orders.created ${NOTHING_VERIFIED}`);
  });

  it('fails on a check an unmet condition skipped', async () => {
    await expect(playing((orders) => orders[7]?.should.match({ sku: 'MUG-01' }))).rejects.toThrow(`db:orders.created ${NOTHING_VERIFIED}`);
  });

  it('fails on the result of a use case handed over', async () => {
    const code = takingHandedOverThenNamed((() => undefined) as never, 'the result of "List the orders"');

    await expect(code.call(undefined, someOrders(), said({}))).rejects.toThrow('the result of "List the orders" was observed, and nothing was verified. Call .should on the result.');
  });

  it('fails on what a browser keeps under a name, kept or not', async () => {
    const code = takingKeptThenNamed((() => undefined) as never, 'storage:shop::cart');

    const refusal = 'storage:shop::cart was observed, and nothing was verified. Call .should on what the browser keeps.';

    await expect(code.call(undefined, [{ sku: 'MUG-01' }], said({}))).rejects.toThrow(refusal);
    await expect(code.call(undefined, undefined, said({}))).rejects.toThrow(refusal);
  });

  it('passes when the library made the callback, which verifies by itself or selects for an absence', async () => {
    const selecting = takingObservedThenNamed(madeByTheLibrary((orders: SeenAll<Order>) => orders.where({ status: 'PAID' })) as never, 'db:orders.created');

    await expect(selecting.call(undefined, someOrders(), said({}))).resolves.toHaveLength(2);
  });

  it('passes on a reading that bears no should, which no callback could verify by one', async () => {
    const code = takingObservedThenNamed((() => undefined) as never, 'cache:statuses');

    await expect(code.call(undefined, new Map([['o-1', 'PAID']]), said({}))).resolves.toBeUndefined();
  });
});

describe('the rows the replay shows as kept', () => {
  it('are those every should of the callback kept, each once, filed under the reading', async () => {
    const read = someOrders();

    await playing((orders) => {
      orders.should.contain({ id: 'o-1' });
      orders.where({ sku: 'MUG-01' }).should.haveCount(2);
    }, read);

    expect(assertionEvidence.matchedIn(read)).toEqual([read[0], read[2]]);
  });

  it('are only elements of the reading: a check on a part of a row points at no row', async () => {
    const read = [{ id: 'o-1', lines: [{ sku: 'MUG-01' }] }];
    const code = takingObservedThenNamed(((orders: { lines: { should: CollectionVocabulary } }[]) => orders[0]!.lines.should.contain({ sku: 'MUG-01' })) as never, 'db:orders.created');

    await code.call(undefined, read, said({}));

    expect(assertionEvidence.matchedIn(read)).toBeUndefined();
  });

  it('are those of the step that verifies, a step that read the same list before leaving none of its own', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.contain({ id: 'o-1' }), read);
    await playing((orders) => orders.should.contain({ id: 'o-2' }), read);

    expect(assertionEvidence.matchedIn(read)).toEqual([read[1]]);
  });

  it('are none when no should points at an element', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.haveCount(3), read);

    expect(assertionEvidence.matchedIn(read)).toBeUndefined();
  });

  it('are the rows of the reading themselves, filed under the reading and not under its view', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.contain({ id: 'o-2' }), read);

    expect(assertionEvidence.matchedIn(read)).toEqual([read[1]]);
    expect(assertionEvidence.matchedIn(read)![0]).toBe(read[1]);
  });

  it('are filed under what each round read, the last round being the one the step keeps', async () => {
    const [first, last] = [someOrders(), someOrders()];
    const code = takingObservedThenNamed(((orders: SeenAll<Order>, { id }: { id: string }) => orders.should.contain({ id })) as never, 'db:orders.created');

    await code.call(undefined, first, said({ id: 'o-1' }));
    await code.call(undefined, last, said({ id: 'o-3' }));

    expect(assertionEvidence.matchedIn(last)).toEqual([last[2]]);
  });
});

describe('the entries of the reading a callback read', () => {
  it('are all of them when a check stands on the whole reading', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.haveCount(3), read);

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  it('are those a where kept, for the check that follows it', async () => {
    const read = someOrders();

    await playing((orders, { sku }) => orders.where({ sku: sku as string }).should.haveCount(2), read);

    expect(entriesRead.takenFrom(read)).toEqual([read[0], read[2]]);
  });

  it('are those contain recognised, the others being left unread', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.contain({ id: 'o-2' }), read);

    expect(entriesRead.takenFrom(read)).toEqual([read[1]]);
  });

  it('are none when the check stands on a selection that kept nothing', async () => {
    const read = someOrders();

    await playing((orders) => orders.where({ sku: 'KETTLE-09' }).should.beEmpty(), read);

    expect(entriesRead.takenFrom(read)).toEqual([]);
  });

  it('are those a filter of the author kept, as a where would', async () => {
    const read = someOrders();

    await playing((orders) => (orders.filter((order) => order.status === 'CANCELLED') as unknown as SeenAll<Order>).should.haveCount(1), read);

    expect(entriesRead.takenFrom(read)).toEqual([read[2]]);
  });

  it('are the element a check stands on', async () => {
    const read = someOrders();

    await playing((orders) => orders[1]!.should.match({ sku: 'LAMP-03' }), read);

    expect(entriesRead.takenFrom(read)).toEqual([read[1]]);
  });

  it('are those of every check of the callback together', async () => {
    const read = someOrders();

    await playing((orders) => {
      orders.should.contain({ id: 'o-1' });
      orders.where({ sku: 'LAMP-03' }).should.haveCount(1);
    }, read);

    expect(entriesRead.takenFrom(read)).toEqual([read[0], read[1]]);
  });

  it('are all of them as soon as one check stands on the whole reading', async () => {
    const read = someOrders();

    await playing((orders) => {
      orders.should.contain({ id: 'o-1' });
      orders.should.haveCount(3);
    }, read);

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  // Which entries a computed value or a function of the author looked at is unknown: none is denounced on a guess.
  it('are all of them when the check stands on what the callback computed', async () => {
    const read = someOrders();

    await playing((orders) => (orders.map((order) => order.sku) as unknown as { should: CollectionVocabulary<string> }).should.contain('LAMP-03'), read);

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  it('are all of them when the check is a function of the author', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.satisfy(() => undefined), read);

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  it('are all of them when the check stands on a part of an entry, not on an entry', async () => {
    const read = [{ id: 'o-1', lines: [{ sku: 'MUG-01' }] }];
    const code = takingObservedThenNamed(((orders: { lines: { should: CollectionVocabulary } }[]) => orders[0]!.lines.should.contain({ sku: 'MUG-01' })) as never, 'db:orders.created');

    await code.call(undefined, read, said({}));

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  it('are all of them when the reading is no list of entries', async () => {
    const read = { id: 'o-1', status: 'PAID' };
    const code = takingObservedThenNamed(((order: Seen<Order>) => order.should.match({ status: 'PAID' })) as never, 'db:orders.created');

    await code.call(undefined, read, said({}));

    expect(entriesRead.takenFrom(read)).toBe('all');
  });

  it('are taken once: the step that took them leaves nothing to the next one', async () => {
    const read = someOrders();

    await playing((orders) => orders.should.contain({ id: 'o-2' }), read);
    entriesRead.takenFrom(read);

    expect(entriesRead.takenFrom(read)).toBeUndefined();
  });

  it('are not said by a callback the library made, which says them itself', async () => {
    const read = someOrders();
    const code = takingObservedThenNamed(madeByTheLibrary(() => undefined), 'db:orders.created');

    await code.call(undefined, read, said({}));

    expect(entriesRead.takenFrom(read)).toBeUndefined();
  });
});
