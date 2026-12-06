import { describe, expect, it } from 'vitest';
import { inputKeysDeclaredIn, migrateUseCaseInput, type DeclaredInputs } from './migrate-use-case-input';

function migrated(source: string, others: readonly string[] = []): string {
  return migrateUseCaseInput(source, 'steps.ts', declaredIn([source, ...others])).content;
}

function declaredIn(sources: readonly string[]): DeclaredInputs {
  return inputKeysDeclaredIn(sources.map((source, index) => ({ file: `file-${index}.ts`, source })));
}

const manualOf = (source: string, others: readonly string[] = []) => migrateUseCaseInput(source, 'steps.ts', declaredIn([source, ...others])).manual;

describe('the exec of a route', () => {
  it('loses its actor and receives its values as one object, destructured under their types', () => {
    expect(migrated(`const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/cart' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string, quantity: number) => http.call({ body: { sku, quantity } }) } });`)).toBe(
      `const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/cart' }, access: 'authenticated', exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }) } });`,
    );
  });

  it('loses its actor alone when it takes no value', () => {
    expect(migrated(`const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http, _actor: Customer) => http.call() } });`)).toBe(
      `const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http) => http.call() } });`,
    );
  });

  it('is left as written when it takes http alone', () => {
    const source = `const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'public', exec: (http) => http.call() } });`;

    expect(migrateUseCaseInput(source, 'use-cases.ts', declaredIn([source]))).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('keeps an optional value optional and a default where the value is read', () => {
    expect(migrated(`const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'public', exec: (http, _actor: Actor, status?: string, page: number = 1, gift = false) => http.call({ query: q(status, page, gift) }) } });`)).toBe(
      `const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'public', exec: (http, { status, page = 1, gift = false }: { status?: string; page?: number; gift?: boolean }) => http.call({ query: q(status, page, gift) }) } });`,
    );
  });

  it('types a value it does not read without destructuring it, under its name without the underscore', () => {
    expect(migrated(`const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, _actor: Actor, _id: string) => http.call() } });`)).toBe(
      `const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, _input: { id: string }) => http.call() } });`,
    );
  });

  it('migrates each trigger of a use case several routes serve', () => {
    expect(
      migrated(`const placeOrder = UseCases.create({ description: 'Place', http: {
  current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string) => http.call({ body: { sku } }) },
  legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string, quantity: number) => http.call({ body: { sku, quantity } }) },
} });`),
    ).toBe(`const placeOrder = UseCases.create({ description: 'Place', http: {
  current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }) },
  legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }) },
} });`);
  });

  it('leaves to a person an exec whose values it cannot name or type', () => {
    const source = `const send = UseCases.create({ description: 'Send', http: { route: { method: 'POST', path: '/x' }, access: 'public', exec: (http, _actor: Actor, ...rest: string[]) => http.call({ body: rest }) } });`;

    expect(migrated(source)).toBe(source);
    expect(manualOf(source)).toEqual(['steps.ts:1  the exec of send takes a value the codemod cannot turn into a key: ...rest: string[]']);
  });
});

describe('the type of the actor an exec of a route no longer receives', () => {
  const exec = (actor: string) => `export const list = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http${actor}) => http.call() } });`;

  it('is no longer imported when nothing else names it', () => {
    expect(migrated(`import { UseCases } from '@semantic-cucumber/cucumber';\nimport type { Customer } from './actors/customer.actor';\n\n${exec(', _customer: Customer')}`)).toBe(
      `import { UseCases } from '@semantic-cucumber/cucumber';\n\n${exec('')}`,
    );
  });

  it('leaves one blank line where its import stood between two', () => {
    expect(migrated(`import { UseCases } from '@semantic-cucumber/cucumber';\n\nimport type { Customer } from './actors/customer.actor';\n\n${exec(', _customer: Customer')}`)).toBe(
      `import { UseCases } from '@semantic-cucumber/cucumber';\n\n${exec('')}`,
    );
  });

  it('leaves its import to the others that import names', () => {
    expect(migrated(`import { UseCases, type Actor } from '@semantic-cucumber/cucumber';\nimport { Customer, Merchant } from './actors';\n\n${exec(', _actor: Actor')}\nconst seller = new Merchant();`)).toBe(
      `import { UseCases } from '@semantic-cucumber/cucumber';\nimport { Customer, Merchant } from './actors';\n\n${exec('')}\nconst seller = new Merchant();`,
    );
  });

  it('stays imported when the file still names it', () => {
    const source = `import type { Customer } from './actors/customer.actor';\n\n${exec(', _customer: Customer')}\nexport const open = UseCases.create({ description: 'Open', ui: { access: 'public', exec: async (customer: Customer) => customer.open(CartPage) } });`;

    expect(migrated(source)).toContain("import type { Customer } from './actors/customer.actor';");
  });
});

describe('an exec the codemod already migrated', () => {
  it('is left as written, its input never taken for an actor', () => {
    const source = `const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/cart' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }) } });
const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, _input: { id: string }) => http.call() } });
const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (actor: Customer, { coupon }: { coupon: string }) => actor.fill(CartPage.coupon, coupon) } });`;

    expect(migrateUseCaseInput(source, 'use-cases.ts', new Map())).toEqual({ content: source, migrated: 0, manual: [] });
  });
});

describe('the exec of a screen', () => {
  it('keeps its actor and receives its values as one object', () => {
    expect(migrated(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (actor: Customer, coupon: string) => { await actor.open(CartPage); await actor.fill(CartPage.coupon, coupon); } } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (actor: Customer, { coupon }: { coupon: string }) => { await actor.open(CartPage); await actor.fill(CartPage.coupon, coupon); } } });`,
    );
  });
});

describe('a call of performs', () => {
  const USE_CASES = `export const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/cart' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string, quantity: number) => http.call({ body: { sku, quantity } }) } });
export const listOrders = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http) => http.call() } });
export const placeOrder = UseCases.create({ description: 'Place', http: {
  current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string) => http.call({ body: { sku } }) },
  legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string, quantity: number) => http.call({ body: { sku, quantity } }) },
} });
export const listPage = UseCases.create({ description: 'List a page', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http, _actor: Actor, page?: number) => http.call({ query: \`page=\${page ?? 1}\` }) } });`;

  it('passes its values under the keys the exec of the use case names, a value named as its key written once', () => {
    expect(migrated(`When.ActorPerforms('the {customer} adds {int} {string}', ({ customer, quantity, value }) => customer.performs(addToCart, value, quantity));`, [USE_CASES])).toBe(
      `When.ActorPerforms('the {customer} adds {int} {string}', ({ customer, quantity, value }) => customer.performs(addToCart, { sku: value, quantity }));`,
    );
  });

  it('is left as written for a use case without input', () => {
    const source = `When.ActorPerforms('the {customer} lists', ({ customer }) => customer.performs(listOrders));`;

    expect(migrated(source, [USE_CASES])).toBe(source);
  });

  it('reads the keys of the trigger it plays', () => {
    expect(migrated(`customer.performs(placeOrder.by('legacy'), 'mug', 2); customer.performs(placeOrder.by('current'), sku);`, [USE_CASES])).toBe(
      `customer.performs(placeOrder.by('legacy'), { sku: 'mug', quantity: 2 }); customer.performs(placeOrder.by('current'), { sku });`,
    );
  });

  it('reads a use case reached through a namespace by its own name', () => {
    expect(migrated(`customer.performs(cart.addToCart, 'mug', 2);`, [USE_CASES])).toBe(`customer.performs(cart.addToCart, { sku: 'mug', quantity: 2 });`);
  });

  it('passes an empty object where every value of the input was left out', () => {
    expect(migrated(`customer.performs(listPage); customer.performs(listPage, 2);`, [USE_CASES])).toBe(`customer.performs(listPage, {}); customer.performs(listPage, { page: 2 });`);
  });

  it('leaves to a person a call whose use case it does not find, never guessing its keys', () => {
    const source = `customer.performs(useCase, 'mug', 2);`;

    expect(migrated(source, [USE_CASES])).toBe(source);
    expect(manualOf(source, [USE_CASES])).toEqual(['steps.ts:1  performs(useCase, …): the exec of this use case was not found']);
  });

  it('leaves to a person a call of a name two use cases declare with different inputs', () => {
    const twice = `const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/v2/cart' }, access: 'public', exec: (http, _actor: Actor, line: Line) => http.call({ body: line }) } });`;
    const source = `customer.performs(addToCart, 'mug', 2);`;

    expect(migrated(source, [USE_CASES, twice])).toBe(source);
    expect(manualOf(source, [USE_CASES, twice])).toEqual(['steps.ts:1  performs(addToCart, …): several use cases of this name declare different inputs']);
  });

  it('leaves to a person a call that spreads its values', () => {
    const source = `customer.performs(addToCart, ...values);`;

    expect(manualOf(source, [USE_CASES])).toEqual(['steps.ts:1  performs(addToCart, …): a spread value has no key']);
  });
});

describe('what the codemod leaves alone or to a person, rather than migrate it wrong', () => {
  const USE_CASES = `export const addToCart = UseCases.create({ description: 'Add', http: { route: { method: 'POST', path: '/cart' }, access: 'authenticated', exec: (http, _actor: Actor, sku: string, quantity: number) => http.call({ body: { sku, quantity } }) } });
export const readCart = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/carts/:id' }, access: 'authenticated', exec: (http, _actor: Actor, id: string) => http.call({ params: { id } }) } });`;

  it('leaves as written an exec that is not one of a use case', () => {
    const source = `const task = { description: 'Rebuild', exec: (db: Db, name: string, force: boolean) => db.rebuild(name, force) };
const handler = { route: '/orders', exec: (request: Request, response: Response, next: Next) => next() };`;

    expect(migrateUseCaseInput(source, 'jobs.ts', new Map())).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('leaves to a person an exec of a route that reads its actor', () => {
    const source = `const greet = UseCases.create({ description: 'Greet', http: { route: { method: 'POST', path: '/greetings' }, access: 'authenticated', exec: (http, customer: Customer, text: string) => http.call({ body: { text, from: customer.name } }) } });`;

    expect(migrated(source)).toBe(source);
    expect(manualOf(source)).toEqual(['steps.ts:1  the exec of greet reads its actor customer: pass what it reads in the input']);
  });

  it('keeps the name of a value its exec reads, whatever it starts with', () => {
    expect(migrated(`const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, _actor: Actor, _id: string) => http.call({ params: { id: _id } }) } });`)).toBe(
      `const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, { _id }: { _id: string }) => http.call({ params: { id: _id } }) } });`,
    );
  });

  it('leaves to a person an exec two values of which would take one key, or none', () => {
    const twice = `const read = UseCases.create({ description: 'Read', http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http, _actor: Actor, _id: string, id: string) => http.call({ params: { id } }) } });`;
    const unnamed = `const ping = UseCases.create({ description: 'Ping', http: { route: { method: 'GET', path: '/ping' }, access: 'public', exec: (http, _actor: Actor, _: string) => http.call() } });`;

    expect(migrated(twice)).toBe(twice);
    expect(manualOf(twice)).toEqual(['steps.ts:1  the exec of read takes a value the codemod cannot turn into a key: _id: string']);
    expect(migrated(unnamed)).toBe(unnamed);
  });

  it('leaves to a person a call whose values hold a comment, which it would drop', () => {
    const source = `customer.performs(\n  addToCart,\n  sku, // the product\n  /* how many */ quantity,\n);`;

    expect(migrated(source, [USE_CASES])).toBe(source);
    expect(manualOf(source, [USE_CASES])).toEqual(['steps.ts:1  performs(addToCart, …): a comment stands between its values']);
  });

  it('migrates a call inside the values of another, and leaves the outer one to a person', () => {
    const source = `await customer.performs(addToCart, (await customer.performs(readCart, cartId)).body.sku, 2);`;

    expect(migrated(source, [USE_CASES])).toBe(`await customer.performs(addToCart, (await customer.performs(readCart, { id: cartId })).body.sku, 2);`);
    expect(manualOf(source, [USE_CASES])).toEqual(['steps.ts:1  performs(addToCart, …): one of its values performs a use case, migrate it after that one']);
  });
});
