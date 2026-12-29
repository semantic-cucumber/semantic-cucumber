import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readDeclarations } from '../../../src/analysis/declarations/step-declarations';

let root: string;

function declarationsOf(source: string) {
  const file = path.join(root, 'steps.ts');
  fs.writeFileSync(file, source);
  return readDeclarations(file, root);
}

const place = (line: number, start: number, end: number) => ({ start: { line, character: start }, end: { line, character: end } });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-left-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('what a definition leaves to write', () => {
  it('reads a body still to write after the budget of its check, as an assistant writes it, a comma after it', () => {
    const [declaration] = declarationsOf(`
Then.Fact(
  'a toast appears',
).shown(
  Layout.toasts,
  within('5s'),
  (shown) => {
    
  },
);
`);

    expect(declaration?.leftToWrite?.map((left) => [left.kind, left.target])).toEqual([['body', 'Layout.toasts']]);
  });

  it('reads an empty callback of a notification, of a refused access as of a business refusal', () => {
    for (const operation of ['AccessDenied', 'BusinessRefusal']) {
      const [declaration] = declarationsOf(`
Then.UI.${operation}('the customer is told why').notifiedBy(Layout.toasts, (toasts) => {});
`);

      expect(declaration?.leftToWrite?.map((left) => [left.kind, left.target])).toEqual([['body', 'Layout.toasts']]);
    }
  });

  it('reads a body holding only the comment an assistant writes there as a body still to write', () => {
    const [declaration] = declarationsOf(`
Then.Fact('a toast says {value:string}').shown(Layout.toasts, within('5s'), (shown, { value }) => {
  // shown.should.contain({ … }) passes when one of them has these values.
});
`);

    expect(declaration?.leftToWrite?.map((left) => left.kind)).toEqual(['body']);
  });

  it('reads an empty answer of an API stubbed in a facet, for the API the facet applies in', () => {
    const [declaration] = declarationsOf(`
Given.Fact('customers knows the customer').applyIn(customers.readProfile, (readProfile) =>
  readProfile.succeedsWith(200, {}),
);
`);

    expect(declaration?.leftToWrite).toEqual([{ kind: 'answer', target: 'customers.readProfile', ...place(2, 32, 34) }]);
  });

  it('reads an empty row inserted in a table, for the table', () => {
    const [declaration] = declarationsOf(`
Given.Fact('{customer} has an address').applyIn(customersDb, (customersDb, { customer }) => customersDb.tables.address.insert({ }));
`);

    expect(declaration?.leftToWrite).toEqual([{ kind: 'row', target: 'customersDb.tables.address', ...place(1, 126, 129) }]);
  });

  it('reads the empty body of a check, for what it checks', () => {
    const [declaration] = declarationsOf(`
Then.Fact('the address is kept').updatedIn(customersDb.tables.address, (delta) => {});
`);

    expect(declaration?.leftToWrite).toEqual([{ kind: 'body', target: 'customersDb.tables.address', ...place(1, 82, 84) }]);
  });

  it('reads the use case a Result has yet to name as the one place left, its check waiting for what it will read', () => {
    const [declaration] = declarationsOf(`
Then.Result(
  'the {actor} sees the order {id:string}',
).of([], (result, { actor, id }) => {
  
});
`);

    expect(declaration?.leftToWrite).toEqual([{ kind: 'useCase', target: 'Then.Result', ...place(3, 5, 7) }]);
  });

  it('reads the empty reading of a system first, its check written or not, as an assistant writes them', () => {
    const [absence, presence] = declarationsOf(`
Then.Fact('the order {id:string} is gone').holdsIn(ordersDb, (ordersDb, { id }) => {}, (read) => read.should.beEmpty());
Then.Fact('the order {id:string} is still open').holdsIn(ordersDb, (ordersDb, { id }) => {}, (read, { id }) => {});
`);

    expect(absence?.leftToWrite).toEqual([{ kind: 'body', target: 'ordersDb', ...place(1, 83, 85) }]);
    expect(presence?.leftToWrite).toEqual([{ kind: 'body', target: 'ordersDb', ...place(2, 89, 91) }]);
  });

  it('reads the empty check of a Result, for the use cases it names', () => {
    const [one, several] = declarationsOf(`
Then.Result('the {actor} sees the cart').of(viewCart, (result) => {});
Then.Result('the {actor} sees the orders').of([
  listOrders,
  searchOrders,
], (result) => {});
`);

    expect(one?.leftToWrite).toEqual([{ kind: 'result', target: 'viewCart', ...place(1, 66, 68) }]);
    expect(several?.leftToWrite).toEqual([{ kind: 'result', target: 'listOrders, searchOrders', ...place(5, 15, 17) }]);
  });

  it('reads no place in a call named of that no Result chains', () => {
    const [declaration] = declarationsOf(`
When.ActorPerforms('the {actor} lists the orders', (actor) => actor.performs(listOrders, Rows.of(listOrders, () => {})));
`);

    expect(declaration?.leftToWrite).toBeUndefined();
  });

  it('reads the empty check of what a reading of the step returned, with or without a window, for the system read', () => {
    const [read, watched] = declarationsOf(`
Then.Fact('the order {id:string} is still open').holdsIn(ordersDb, (ordersDb, { id }) => ordersDb.orderOf(id), (read) => {});
Then.Fact('the cart keeps {sku:string}').holdsIn(
  cartDb,
  within('5s'),
  (cartDb, { sku }) => cartDb.linesOf(sku),
  (lines, { sku }) => {
  },
);
`);

    expect(read?.leftToWrite).toEqual([{ kind: 'body', target: 'ordersDb', ...place(1, 121, 123) }]);
    expect(watched?.leftToWrite).toEqual([{ kind: 'body', target: 'cartDb', start: { line: 6, character: 22 }, end: { line: 7, character: 3 } }]);
  });

  it('keeps a filled answer, row or body, and an answer given with no body', () => {
    const [declaration] = declarationsOf(`
Given.Fact('customers knows the customer as {name:string}').applyIn(customers.readProfile, (readProfile, { name }) => readProfile.succeedsWith(200, { name }))
  .applyIn(customersDb, (customersDb) => customersDb.tables.address.insert({ id: 'a-home' }))
  .applyIn(inventory.releaseStock, (releaseStock) => releaseStock.succeedsWith(200));
`);

    expect(declaration?.leftToWrite).toBeUndefined();
  });

  it('keeps a Result that names its use case and checks what it read, and a reading whose check is written', () => {
    const found = declarationsOf(`
Then.Result('the {actor} sees the cart').of([viewCart], (result) => result.should.haveAtLeast(1));
Then.Fact('the order {id:string} is still open').holdsIn(ordersDb, (ordersDb, { id }) => ordersDb.orderOf(id), (read, { id }) => read.should.match({ id }));
`);

    expect(found.map((declaration) => declaration.leftToWrite)).toEqual([undefined, undefined]);
  });

  it('reads each place of the definition it belongs to, in the order written', () => {
    const found = declarationsOf(`
Given.Fact('the profile and the address').applyIn(customers.readProfile, (readProfile) => readProfile.succeedsWith(200, {}))
  .applyIn(customersDb, (customersDb) => customersDb.tables.address.insert({}));
Given.Fact('nothing left').applyIn(customersDb, (customersDb) => customersDb.lock('c-1'));
`);

    expect(found.map((declaration) => declaration.leftToWrite?.map((left) => left.kind))).toEqual([['answer', 'row'], undefined]);
  });
});
