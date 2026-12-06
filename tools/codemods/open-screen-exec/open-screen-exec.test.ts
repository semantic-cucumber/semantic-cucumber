import { describe, expect, it } from 'vitest';
import { openScreenExec } from './open-screen-exec';

const opened = (source: string): string => openScreenExec(source, 'use-cases.ts').content;

describe('the exec of a screen', () => {
  it('no longer annotates its actor with a class of the project, its input left as written', () => {
    expect(opened(`export const cancelOrder = UseCases.create({ description: 'Cancel an order', ui: { access: 'authenticated', exec: async (customer: Customer, { orderId }: { orderId: string }) => { await customer.open(OrderPage, { orderId }); } } });`)).toBe(
      `export const cancelOrder = UseCases.create({ description: 'Cancel an order', ui: { access: 'authenticated', exec: async (customer, { orderId }: { orderId: string }) => { await customer.open(OrderPage, { orderId }); } } });`,
    );
  });

  it('counts each actor it stops annotating', () => {
    const source = `export const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: Customer) => customer.open(CartPage) } });
export const openOrders = UseCases.create({ description: 'Open the orders', ui: { access: 'authenticated', exec: async (customer: Customer) => customer.open(OrdersPage) } });`;

    expect(openScreenExec(source, 'use-cases.ts')).toEqual({
      content: `export const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer) => customer.open(CartPage) } });
export const openOrders = UseCases.create({ description: 'Open the orders', ui: { access: 'authenticated', exec: async (customer) => customer.open(OrdersPage) } });`,
      migrated: 2,
      manual: [],
    });
  });

  it('loses the annotation of each trigger of a use case several screens serve', () => {
    expect(
      opened(`export const addToCart = UseCases.create({ description: 'Add to the cart', ui: {
  fromCatalog: { access: 'authenticated', exec: async (shopper: Customer, { name }: { name: string }) => { await shopper.open(CatalogPage); } },
  fromProduct: { access: 'authenticated', exec: async (shopper: Customer, { sku }: { sku: string }) => { await shopper.open(ProductPage, { sku }); } },
} });`),
    ).toBe(`export const addToCart = UseCases.create({ description: 'Add to the cart', ui: {
  fromCatalog: { access: 'authenticated', exec: async (shopper, { name }: { name: string }) => { await shopper.open(CatalogPage); } },
  fromProduct: { access: 'authenticated', exec: async (shopper, { sku }: { sku: string }) => { await shopper.open(ProductPage, { sku }); } },
} });`);
  });

  it('loses a union of classes', () => {
    expect(opened(`const openCatalog = UseCases.create({ description: 'Open the catalog', ui: { access: 'authenticated', exec: async (actor: Customer | Merchandiser) => actor.open(CatalogPage) } });`)).toBe(
      `const openCatalog = UseCases.create({ description: 'Open the catalog', ui: { access: 'authenticated', exec: async (actor) => actor.open(CatalogPage) } });`,
    );
  });

  it('loses the instance type of a class', () => {
    expect(opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: InstanceType<typeof Customer>) => customer.open(CartPage) } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer) => customer.open(CartPage) } });`,
    );
  });

  it('loses its annotation when written as a function', () => {
    expect(opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async function (customer: Customer, { coupon }: { coupon: string }) { await customer.fill(CartPage.coupon, coupon); } } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async function (customer, { coupon }: { coupon: string }) { await customer.fill(CartPage.coupon, coupon); } } });`,
    );
  });

  it('loses its annotation when written as a method', () => {
    expect(opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', async exec(customer: Customer) { await customer.open(CartPage); } } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', async exec(customer) { await customer.open(CartPage); } } });`,
    );
  });

  it('keeps the annotation of the actor of the library, which compiles', () => {
    const source = `const signIn = UseCases.create({ description: 'Sign in', ui: { access: 'public', exec: async (visitor: Actor, { email }: { email: string }) => { await visitor.fill(SignInPage.email, email); } } });`;

    expect(openScreenExec(source, 'use-cases.ts')).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('is left as written on a second pass', () => {
    const once = opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: Customer, { coupon }: { coupon: string }) => customer.fill(CartPage.coupon, coupon) } });`);

    expect(openScreenExec(once, 'use-cases.ts')).toEqual({ content: once, migrated: 0, manual: [] });
  });
});

describe('an actor the exec of a screen destructures', () => {
  const source = `import type { Customer } from './actors/customer.actor';

export const openCart = UseCases.create({
  description: 'Open the cart',
  ui: {
    access: 'authenticated',
    exec: async ({ name }: Customer) => {
      await greet(name);
    },
  },
});`;

  it('is left to a person, the file as written and the place named by its line', () => {
    expect(openScreenExec(source, 'cart/use-cases.ts')).toEqual({
      content: source,
      migrated: 0,
      manual: ['cart/use-cases.ts:7  the exec of openCart destructures its actor typed Customer: name the actor without a type, then read what the pattern took from it'],
    });
  });

  it('is named with its trigger when several screens serve the use case', () => {
    expect(openScreenExec(`const addToCart = UseCases.create({ description: 'Add', ui: { fromCatalog: { access: 'authenticated', exec: async ({ name }: Customer) => greet(name) } } });`, 'use-cases.ts').manual).toEqual([
      "use-cases.ts:1  the exec of addToCart.by('fromCatalog') destructures its actor typed Customer: name the actor without a type, then read what the pattern took from it",
    ]);
  });
});

describe('an exec that is not the one of a screen', () => {
  it('keeps the annotations of a route', () => {
    const source = `const listOrders = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http: Http, { page }: { page: number }) => http.call({ query: \`page=\${page}\` }) } });`;

    expect(openScreenExec(source, 'use-cases.ts')).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('keeps the annotations of each route of a use case several routes serve', () => {
    const source = `const placeOrder = UseCases.create({ description: 'Place', http: { current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http: Http) => http.call() } } });`;

    expect(openScreenExec(source, 'use-cases.ts')).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('loses nothing on a route of the use case whose screen loses its annotation', () => {
    expect(opened(`const placeOrder = UseCases.create({ description: 'Place', http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http: Http) => http.call() }, ui: { access: 'authenticated', exec: async (customer: Customer) => customer.click(CartPage.order) } });`)).toBe(
      `const placeOrder = UseCases.create({ description: 'Place', http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http: Http) => http.call() }, ui: { access: 'authenticated', exec: async (customer) => customer.click(CartPage.order) } });`,
    );
  });

  it('keeps its annotation outside the declaration of a use case', () => {
    const source = `const panel = { ui: { access: 'authenticated', exec: async (customer: Customer) => customer.open(CartPage) } };`;

    expect(openScreenExec(source, 'panel.ts')).toEqual({ content: source, migrated: 0, manual: [] });
  });
});

describe('the class the exec of a screen no longer names', () => {
  const useCase = (actor: string) => `export const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (${actor}) => customer.open(CartPage) } });`;

  it('is no longer imported when nothing else names it', () => {
    expect(opened(`import { UseCases } from '@semantic-cucumber/cucumber';\nimport type { Customer } from './actors/customer.actor';\n\n${useCase('customer: Customer')}`)).toBe(
      `import { UseCases } from '@semantic-cucumber/cucumber';\n\n${useCase('customer')}`,
    );
  });

  it('leaves one blank line where its import stood between two', () => {
    expect(opened(`import { UseCases } from '@semantic-cucumber/cucumber';\n\nimport type { Customer } from './actors/customer.actor';\n\n${useCase('customer: Customer')}`)).toBe(
      `import { UseCases } from '@semantic-cucumber/cucumber';\n\n${useCase('customer')}`,
    );
  });

  it('leaves its import to the other names it imports', () => {
    expect(opened(`import { Customer, Merchandiser } from './actors';\n\n${useCase('customer: Customer')}\nconst seller = new Merchandiser();`)).toBe(
      `import { Merchandiser } from './actors';\n\n${useCase('customer')}\nconst seller = new Merchandiser();`,
    );
  });

  it('stays imported when the file still names it', () => {
    expect(opened(`import { Customer } from './actors';\n\n${useCase('customer: Customer')}\nconst regular = new Customer();`)).toBe(
      `import { Customer } from './actors';\n\n${useCase('customer')}\nconst regular = new Customer();`,
    );
  });

  it('is no longer imported for each class of a union', () => {
    expect(opened(`import type { Customer, Merchandiser } from './actors';\nimport { CartPage } from './pages';\n\n${useCase('customer: Customer | Merchandiser')}`)).toBe(
      `import { CartPage } from './pages';\n\n${useCase('customer')}`,
    );
  });

  it('is no longer imported when the annotation took the instance type of it', () => {
    expect(opened(`import { Customer } from './actors';\nimport { CartPage } from './pages';\n\n${useCase('customer: InstanceType<typeof Customer>')}`)).toBe(
      `import { CartPage } from './pages';\n\n${useCase('customer')}`,
    );
  });

  it('stays imported when an actor left to a person still names it', () => {
    const source = `import type { Customer } from './actors';\n\n${useCase('{ name }: Customer')}`;

    expect(opened(source)).toBe(source);
  });
});

describe('an object written deeper than the entry of a screen', () => {
  it('keeps the annotations of its exec, under an entry that loses its own', () => {
    expect(
      openScreenExec(
        `import type { Options } from './options';\n\nconst openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: Customer) => customer.open(CartPage), hooks: { exec: (options: Options) => options } } });`,
        'use-cases.ts',
      ),
    ).toEqual({
      content: `import type { Options } from './options';\n\nconst openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer) => customer.open(CartPage), hooks: { exec: (options: Options) => options } } });`,
      migrated: 1,
      manual: [],
    });
  });

  it('keeps the annotations of its exec in the body of the exec of a screen', () => {
    expect(opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: Customer) => customer.open(CartPage, { ui: { exec: (client: Client) => client } }) } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer) => customer.open(CartPage, { ui: { exec: (client: Client) => client } }) } });`,
    );
  });

  it('keeps the annotations of its exec in the body of the exec of a route', () => {
    const source = `const listOrders = UseCases.create({ description: 'List', http: { route: { method: 'GET', path: '/orders' }, access: 'authenticated', exec: (http) => http.call({ body: { ui: { exec: (client: Client) => client } } }) } });`;

    expect(openScreenExec(source, 'use-cases.ts')).toEqual({ content: source, migrated: 0, manual: [] });
  });
});

describe('an actor the codemod cannot open without risk', () => {
  const leftAsWritten = (source: string, reason: string) => expect(openScreenExec(source, 'use-cases.ts')).toEqual({ content: source, migrated: 0, manual: [`use-cases.ts:1  the exec of openCart ${reason}`] });

  it('is left to a person when the exec declares its this before it', () => {
    leftAsWritten(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', async exec(this: Holder, customer: Customer) { await customer.open(CartPage); } } });`,
      'declares its this before its actor typed Customer: take the type of the actor out by hand',
    );
  });

  it('is left to a person when a rest parameter takes it', () => {
    leftAsWritten(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (...all: [Customer, { coupon: string }]) => all[0].open(CartPage) } });`,
      'takes its actor in a rest parameter typed [Customer, { coupon: string }]: name the actor without a type, then its input',
    );
  });

  it('is left to a person when a comment stands between its name and the end of its type', () => {
    leftAsWritten(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (/* who */ customer /* the buyer */ : /* class */ Customer /* after */, { coupon }: { coupon: string }) => customer.fill(CartPage.coupon, coupon) } });`,
      'holds a comment between its actor and the end of the type Customer: take the type out by hand and keep the comment',
    );
  });

  it('loses its type and keeps the comments written around it', () => {
    expect(opened(`const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (/* who */ customer: Customer /* after */, { coupon }: { coupon: string }) => customer.fill(CartPage.coupon, coupon) } });`)).toBe(
      `const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (/* who */ customer /* after */, { coupon }: { coupon: string }) => customer.fill(CartPage.coupon, coupon) } });`,
    );
  });
});

describe('a key the type of an actor declares', () => {
  it('is not taken for a class, the import of that name left as written', () => {
    expect(opened(`import { Customer, name } from './actors';\n\nexport const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer: Customer & { name: string }) => customer.open(CartPage) } });`)).toBe(
      `import { name } from './actors';\n\nexport const openCart = UseCases.create({ description: 'Open the cart', ui: { access: 'authenticated', exec: async (customer) => customer.open(CartPage) } });`,
    );
  });
});
