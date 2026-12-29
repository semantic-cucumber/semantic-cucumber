import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';
import { refusedByCheck } from '../../src/entry-points/cli/check/check-refusals';

let root: string;

const INIT = `import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
class Customer extends Actors.Human {}
initSemantics({ actors: { customer: Customer, merchant: Customer } });
`;

function write(files: Readonly<Record<string, string>>): void {
  for (const [relative, content] of Object.entries({ 'semantics/init.ts': INIT, 'features/cart/cart.feature': 'Feature: Cart\n', ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-misplaced-acts-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const found = () => check({ root }).misplacedActs.map(({ line, cause, expression }) => [line, cause, expression]);

describe('an act written under the other When of an actor', () => {
  it('names a use case performed among gestures, in any of its ways', () => {
    write({
      'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';

When.ActorInteractsWithUI('the {customer} opens the cart', 'the menu', ({ customer }) => customer.click(Layout.cart))
  .via('the address', ({ customer: member }) => member.performs(openCart));
`,
    });

    expect(found()).toEqual([[3, 'performsAmongGestures', 'customer.performs']]);
  });

  it('names a gesture made where a use case is performed, on whichever actor of the phrase', () => {
    write({
      'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('the {customer} shows the cart to the {merchant}', async ({ customer, merchant: seller }) => {
  await customer.performs(openCart);
  await seller.click(Cart.share);
});
`,
    });

    expect(found()).toEqual([[3, 'gestureAmongUseCases', 'merchant.click']]);
  });

  it('leaves alone what only reads like a gesture', () => {
    write({
      'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('the {customer} orders {sku:string}', async ({ customer, sku }) => {
  // customer.click(Cart.order)
  const rows = await db.select(sku);
  await page.open(Cart);
  log('customer.click(Cart.order)');
  return customer.performs(placeOrder, { sku });
}).forLegacyScenarios(async ({ customer }) => customer.click(Cart.order));
`,
    });

    expect(found()).toEqual([]);
  });

  it('leaves alone a namesake of the actor, a member of something else or a name declared again', () => {
    write({
      'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';

When.ActorPerforms('the {customer} orders', async ({ customer }) => {
  await api.customer.check();
  return customer.performs(placeOrder);
});

When.ActorPerforms('the {customer} purges', async ({ customer }) => {
  ids.forEach((customer) => customer.clear());
  return customer.performs(purge);
});

When.ActorPerforms('the {customer} signs', async (named) => {
  const customer = sdk();
  customer.open();
  return named.customer.performs(sign);
});
`,
    });

    expect(found()).toEqual([]);
  });

  it.each([
    ['an optional call', "({ customer }) => customer?.click(Cart.share)"],
    ['a callback reading its names', "(named) => rows.map(({ id }) => named.customer.click(id))"],
    ['a call inside a template', "async ({ customer }) => log(`at ${await customer.click(Cart.share)}`)"],
    ['a callback given a table too', "({ customer }, table) => customer.click(Cart.share)"],
  ])('names a gesture made by %s', (_case, callback) => {
    write({ 'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('the {customer} shares', ${callback});\n` });

    expect(found()).toEqual([[2, 'gestureAmongUseCases', 'customer.click']]);
  });

  it.each([
    ['a When that plays a use case', "When.ActorPerforms('the {customer} cancels', ({ customer }) => customer.performs(cancel, { id: customer.resultOf(placeOrder).id }))"],
    ['a When of gestures', "When.ActorInteractsWithUI('the {customer} looks', ({ customer }) => log(customer.resultOf(placeOrder)))"],
    ['a Given', "Given.ActorHasAccessToScope('the {customer} has {order:scope}', ({ customer }) => customer.resultOf(placeOrder))"],
    ['a fact set in a system', "Given.Fact('an order of {customer}').applyIn(db, (orders, { customer }) => orders.seed(customer.resultOf(placeOrder)))"],
    ['a Then.Result, given it first', "Then.Result('the {customer} is answered').of(placeOrder, (result, { customer }) => check(result, customer.resultOf(placeOrder)))"],
  ])('names a result read by %s', (_case, step) => {
    write({ 'steps/cart.steps.ts': `import { Given, Then, When } from '@semantic-cucumber/cucumber';\n${step};\n` });

    expect(found()).toEqual([[2, 'resultOutsideAFact', 'customer.resultOf']]);
  });

  it.each([
    ['a Then.Result', "Then.Result('the {customer} is answered').of(placeOrder, (result, named) => check(result, named.customer.resultOf(placeOrder)))"],
    ['a fact set in a system', "Given.Fact('an order of {customer}').applyIn(db, async (db, named: Named) => db.seed(named.customer.resultOf(placeOrder)))"],
  ])('names a result read from the names %s is given second, undestructured', (_case, step) => {
    write({ 'steps/cart.steps.ts': `import { Given, Then } from '@semantic-cucumber/cucumber';\n${step};\n` });

    expect(found()).toEqual([[2, 'resultOutsideAFact', 'customer.resultOf']]);
  });

  it.each([
    ['a Given', "Given.Fact('an order of {customer}').applyIn(db, (db, { customer }) => customer.performs(placeOrder))"],
    ['a Given reading its names', "Given.Fact('an order of {customer}').applyIn(db, (db, named) => named.customer.performs(placeOrder))"],
    ['a check of a Then.Fact', "Then.Fact('an order of {customer}').holdsIn(db, (db, { customer }) => customer.performs(placeOrder), () => undefined)"],
    ['a Then.Result', "Then.Result('the {customer} is answered').of(placeOrder, (result, { customer }) => customer.performs(placeOrder))"],
  ])('names a use case played by %s', (_case, step) => {
    write({ 'steps/cart.steps.ts': `import { Given, Then } from '@semantic-cucumber/cucumber';\n${step};\n` });

    expect(found()).toEqual([[2, 'performsOutsideItsWhen', 'customer.performs']]);
  });

  it.each([
    ['one parameter', '(row) => row.customer.clear()'],
    ['several parameters', '(row, index) => row.customer.clear()'],
  ])('leaves alone the member of a row, in a nested callback of %s', (_case, nested) => {
    write({ 'steps/cart.steps.ts': `import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('the {customer} purges', ({ customer }) => { rows.forEach(${nested}); return customer.performs(purge); });\n` });

    expect(found()).toEqual([]);
  });

  it('says nothing of a result read by a check of a Then.Fact', () => {
    write({
      'steps/cart.steps.ts': `import { Then } from '@semantic-cucumber/cucumber';\nThen.Fact('stock is held for {customer}').requested(stock.hold, (calls, { customer }) => calls.should.contain({ body: { id: customer.resultOf(placeOrder).id } }));\n`,
    });

    expect(found()).toEqual([]);
  });

  it('names a result read from the exec of a screen', () => {
    write({
      'semantics/use-cases.ts': `import { UseCases } from '@semantic-cucumber/cucumber';
export const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'public', exec: async (actor, { merchant }) => actor.open(merchant.resultOf(approve)) } });
`,
    });

    expect(found()).toEqual([[2, 'resultOutsideAFact', 'merchant.resultOf']]);
  });

  it('names a use case performed from the exec of a screen, whoever performs it', () => {
    write({
      'semantics/use-cases.ts': `import { UseCases } from '@semantic-cucumber/cucumber';

export const openCart = UseCases.create({
  description: 'Open the cart',
  ui: {
    access: 'public',
    exec: async (actor, { merchant }) => {
      await actor.open(CartPage);
      await merchant.performs(approve);
    },
  },
});
`,
    });

    expect(found()).toEqual([[3, 'performsInScreenExec', 'merchant.performs']]);
  });

  it.each([
    ['the actor it is given', 'async (actor, { id }) => actor.performs(approve, { id })', 'performsInScreenExec', 'actor.performs'],
    ['another actor, its name changed', 'async (actor, { merchant: seller }) => seller.performs(approve)', 'performsInScreenExec', 'seller.performs'],
    ['an actor of its input, undestructured', 'async (actor, input) => input.merchant.performs(approve)', 'performsInScreenExec', 'input.merchant.performs'],
  ])('names an act of the exec of a screen made on %s', (_case, exec, cause, expression) => {
    write({ 'semantics/use-cases.ts': `import { UseCases } from '@semantic-cucumber/cucumber';\nexport const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'public', exec: ${exec} } });\n` });

    expect(found()).toEqual([[2, cause, expression]]);
  });

  it.each(['calculator.resultOf(a)', 'lib.math.resultOf(a)', 'lib.math.performs(a)', 'scheduler.performs(a)', 'lib.actor.resultOf(a)'])(
    'leaves alone %s in the exec of a screen, which is called on no actor it was given',
    (call) => {
      write({ 'semantics/use-cases.ts': `import { UseCases } from '@semantic-cucumber/cucumber';\nexport const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'public', exec: async (actor, { a }) => actor.fill(Cart.total, ${call}) } });\n` });

      expect(found()).toEqual([]);
    },
  );

  it('is refused', () => {
    write({ 'steps/cart.steps.ts': "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorInteractsWithUI('the {customer} leaves', ({ customer }) => customer.performs(leave));\n" });

    expect(refusedByCheck(check({ root }))).toBe(true);
  });
});
