import { describe, expect, it } from 'vitest';
import { readActions } from '../../../src/analysis/declarations/actions';

describe('readActions — a use case of the screen', () => {
  it('reads its access, its actor and the page its exec opens', () => {
    const [action] = readActions(`
      export const cancelOrder = UseCases.create({
        description: 'Cancel an order',
        ui: {
          access: 'authenticated',
          exec: async (customer, { orderId }: { orderId: string }) => {
            await customer.open(OrderPage, { orderId });
            await customer.click(OrderPage.cancel);
          },
        },
      });
    `);

    expect(action).toEqual({
      name: 'cancelOrder',
      description: 'Cancel an order',
      routes: [],
      ui: { access: 'authenticated', pages: ['OrderPage'], starts: [{ page: 'OrderPage', access: 'authenticated' }], line: 2 },
    });
  });

  it('says it cannot read where an exec starts when the page is not a declared constant', () => {
    const [action] = readActions(`
      const visit = UseCases.create({
        description: 'Visit a page',
        ui: { access: 'public', exec: (visitor, { page }: { page: AnyPage }) => visitor.open(page) },
      });
    `);

    expect(action?.ui).toEqual({ access: 'public', pages: [], starts: [], line: 2, startUnread: { line: 2 } });
  });

  it('says it cannot read where an exec starts when it opens nothing itself', () => {
    const [action] = readActions(`
      const checkOut = UseCases.create({
        description: 'Check out',
        ui: { access: 'authenticated', exec: (customer) => throughTheMenu(customer) },
      });
    `);

    expect(action?.ui).toEqual({ access: 'authenticated', pages: [], starts: [], line: 2, startUnread: { line: 2 } });
  });

  it('refuses an entry that does not say who may play it', () => {
    const [action] = readActions(`
      const checkOut = UseCases.create({
        description: 'Check out',
        ui: { exec: (customer) => customer.open(CartPage) },
      });
    `);

    expect(action?.accessProblem).toEqual({ line: 2, cause: 'missing' });
  });

  it('reads each trigger of a table: its name, its page, its access', () => {
    const [action] = readActions(`
      const placeOrder = UseCases.create({
        description: 'Place an order',
        ui: {
          fromCart: { access: 'authenticated', exec: (customer) => customer.open(CartPage) },
          fromProduct: { access: 'authenticated', exec: (customer, { sku }: { sku: string }) => customer.open(ProductPage, { sku }) },
        },
      });
    `);

    expect(action).toMatchObject({
      routes: [],
      ui: { access: 'authenticated', pages: ['CartPage', 'ProductPage'], triggers: ['fromCart', 'fromProduct'] },
    });
    expect(action?.shapeProblem).toBeUndefined();
  });

  // A page and a use case declare two accesses: each entry is set against the page it starts on.
  it('reads the page each entry starts on, with that entry’s own access', () => {
    const [action] = readActions(`
      const addToCart = UseCases.create({
        description: 'Add to the cart',
        ui: {
          fromProduct: { access: 'public', exec: (visitor: Actor, { sku }: { sku: string }) => visitor.open(ProductPage, { sku }) },
          fromCatalog: { access: 'public', exec: (visitor) => visitor.open(CatalogPage) },
        },
      });
    `);

    expect(action?.ui?.starts).toEqual([
      { page: 'ProductPage', access: 'public' },
      { page: 'CatalogPage', access: 'public' },
    ]);
  });

  // Two entries are two ways to the same gesture, and a gesture has one access: the report has no access to choose.
  it('refuses a screen whose entries declare different accesses', () => {
    const [action] = readActions(`
      const addToCart = UseCases.create({
        description: 'Add to the cart',
        ui: {
          fromProduct: { access: 'public', exec: (visitor: Actor, { sku }: { sku: string }) => visitor.open(ProductPage, { sku }) },
          fromAccount: { access: 'authenticated', exec: (customer) => customer.open(AccountPage) },
        },
      });
    `);

    expect(action?.accessProblem).toEqual({ line: 2, cause: 'mixed', expression: 'fromProduct public, fromAccount authenticated' });
    expect(action?.ui?.access).toBeUndefined();
  });

  it('reads the page an exec opens when the type of its input names that page', () => {
    const [action] = readActions(`
      const readOrder = UseCases.create({
        description: 'Read an order',
        ui: { access: 'authenticated', exec: async (customer, { order }: { order: ParamsOf<typeof OrderPage> }) => { await customer.open(OrderPage, order); } },
      });
    `);

    expect(action?.ui?.pages).toEqual(['OrderPage']);
  });

  it('reads the page of an exec written in parentheses', () => {
    const [action] = readActions(`
      const browse = UseCases.create({
        description: 'Browse the catalog',
        ui: { access: 'public', exec: (async (visitor: Visitor) => { await visitor.open(CatalogPage); }) },
      });
    `);

    expect(action?.ui?.pages).toEqual(['CatalogPage']);
  });
});
