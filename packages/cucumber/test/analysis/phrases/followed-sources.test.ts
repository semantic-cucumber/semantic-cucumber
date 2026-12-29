import { describe, expect, it } from 'vitest';
import { withSourcesFollowed } from '../../../src/analysis/phrases/followed-sources';
import type { StepDeclaration } from '../../../src/analysis/declarations/step-declarations';

const factOn = (...observed: string[]): StepDeclaration =>
  ({ pattern: 'a quote is kept', operation: 'Fact', checks: observed.map((observes) => ({ verb: 'changedIn', observes })) }) as unknown as StepDeclaration;

const observedBy = (source: string | readonly string[], ...observed: string[]): readonly string[] =>
  withSourcesFollowed([factOn(...observed)], [source].flat())[0]!.checks!.map((check) => check.observes);

describe('a fact verified on a derived slice', () => {
  it('reads the source of a constant', () => {
    const view = `export const quoteKeys = derived(quotesCache.keys.quotes.created, 'quote keys', (kept) => kept);`;

    expect(observedBy(view, 'quoteKeys')).toEqual(['quotesCache.keys.quotes.created']);
  });

  it('follows a chain of derived slices across the files of the corpus', () => {
    const slices = `export const quotes = derived(quotesCache.keys.quotes, 'quotes', (kept) => kept);`;
    const views = `import { quotes } from './slices';\nexport const quoteTotals: Totals = derived<Mark, Quote[], number[]>(quotes, 'totals', (kept) => kept);`;

    expect(observedBy([views, slices], 'quoteTotals')).toEqual(['quotesCache.keys.quotes']);
  });

  it('reads the source of a readonly field through the instance of its class', () => {
    const view = `class OrdersDb extends Systems.Database.with({ name: 'db:orders', tables: { orders: table('orders') } }) {
  readonly shippedOrders = derived(this.tables.orders.updated, 'shipped', (rows) => rows);
}
export const ordersDb = OrdersDb.create();`;

    expect(observedBy(view, 'ordersDb.shippedOrders')).toEqual(['ordersDb.tables.orders.updated']);
  });

  it('substitutes what a fact observes and each system it applies in', () => {
    const declaration = { pattern: 'quotes', operation: 'State', observes: 'quoteKeys', facets: ['quoteKeys'] } as unknown as StepDeclaration;
    const [read] = withSourcesFollowed([declaration], [`const quoteKeys = derived(quotesCache.keys.quotes, 'keys', (kept) => kept);`]);

    expect([read!.observes, read!.facets]).toEqual(['quotesCache.keys.quotes', ['quotesCache.keys.quotes']]);
  });

  it('substitutes nothing for a name the corpus declares twice', () => {
    const first = `export const quoteKeys = derived(quotesCache.keys.quotes, 'keys', (kept) => kept);`;
    const second = `const quoteKeys = derived(ordersCache.keys.orders, 'keys', (kept) => kept);`;

    expect(observedBy([first, second], 'quoteKeys')).toEqual(['quoteKeys']);
  });

  it('substitutes nothing for a name a destructuring also binds', () => {
    const view = `export const mails = derived(mailbox.messages, 'mails', (read) => read);`;
    const other = `export const { mails } = inbox;`;

    expect(observedBy([view, other], 'mails')).toEqual(['mails']);
  });

  it('substitutes nothing for a name a steps file declares again inside a function', () => {
    const view = `export const quoteKeys = derived(quotesCache.keys.quotes, 'keys', (kept) => kept);`;
    const steps = `Then.Fact('quotes').holdsIn(quoteKeys, (kept) => {\n  const quoteKeys = kept.map(String);\n  return quoteKeys;\n});`;

    expect(observedBy([view, steps], 'quoteKeys')).toEqual(['quoteKeys']);
  });

  it('substitutes nothing for a field of two classes of the same name', () => {
    const view = (source: string) => `class Views { readonly shipped = derived(${source}, 'shipped', (rows) => rows); }\nexport const views = new Views();`;

    expect(observedBy([view('ordersDb.tables.orders'), view('billingDb.tables.invoices')], 'views.shipped')).toEqual(['views.shipped']);
  });

  it('leaves a slice derived from journals read together as written', () => {
    const view = `const announced = derived(together('announced', bus.topics.orders, bus.topics.audit), 'announced', (read) => read);`;

    expect(observedBy(view, 'announced')).toEqual(['announced']);
  });

  it('ignores a declaration written in a comment', () => {
    expect(observedBy(`// const quoteKeys = derived(quotesCache.keys.quotes, 'keys', (kept) => kept);`, 'quoteKeys')).toEqual(['quoteKeys']);
  });
});

describe('a fact verified on a part taken out of its system by a destructuring', () => {
  it('reads the table of the database, under its name or another', () => {
    const steps = `const { orders, cartLines: basket } = shopDb.tables;`;

    expect(observedBy(steps, 'orders', 'basket')).toEqual(['shopDb.tables.orders', 'shopDb.tables.cartLines']);
  });

  it('keeps what a check reads of it, the rows created in it for an absence', () => {
    const steps = `const { orders } = shopDb.tables;`;

    expect(observedBy(steps, 'orders.created')).toEqual(['shopDb.tables.orders.created']);
  });

  it('reads a collection or a key the same way', () => {
    const steps = `const { reviews } = shopStore.collections;\nconst { carts } = shopCache.keys`;

    expect(observedBy(steps, 'reviews', 'carts')).toEqual(['shopStore.collections.reviews', 'shopCache.keys.carts']);
  });

  it('follows a name several files take out of the same system, another one renaming it', () => {
    const first = `const { orders } = shopDb.tables;`;
    const renaming = `const { orders: placed } = shopDb.tables;`;

    expect(observedBy([first, first, renaming], 'orders', 'placed')).toEqual(['shopDb.tables.orders', 'shopDb.tables.orders']);
  });

  it('leaves a name two systems give, or one also declared otherwise', () => {
    const shop = `const { orders, invoices } = shopDb.tables;`;
    const other = `const { orders } = billingDb.tables;\nconst invoices = readInvoices();`;

    expect(observedBy([shop, other], 'orders', 'invoices')).toEqual(['orders', 'invoices']);
  });

  it('leaves a name taken out of anything else than the parts of a system', () => {
    const steps = `const { orders } = inbox;\nconst { lines } = shopDb.tables.orders;\nconst { rows } = shopDb.tables();`;

    expect(observedBy(steps, 'orders', 'lines', 'rows')).toEqual(['orders', 'lines', 'rows']);
  });

  it('reads it where the pattern carries a type or a comment', () => {
    const typed = `const { orders }: ShopTables = shopDb.tables;`;
    const commented = `const {\n  reviews, // what customers wrote\n  carts,\n} = shopStore.collections;`;

    expect(observedBy([typed, commented], 'orders', 'reviews', 'carts')).toEqual(['shopDb.tables.orders', 'shopStore.collections.reviews', 'shopStore.collections.carts']);
  });

  it('follows a part another file imports from the one that exports it', () => {
    const view = `export const { orders } = shopDb.tables;`;
    const steps = `import { orders } from './views';`;

    expect(observedBy([view, steps], 'orders')).toEqual(['shopDb.tables.orders']);
  });

  it.each([`import { orders } from './systems';`, `import orders from './systems';`, `import * as orders from './systems';`, `import { journal as orders } from './systems';`])(
    'leaves a name another file imports from elsewhere: %s',
    (imported) => {
      expect(observedBy([`const { orders } = shopDb.tables;`, imported], 'orders')).toEqual(['orders']);
    },
  );

  it.each([`const slashes = /[/*]/;`, 'const tick = /`/;\nconst files = `src/**`;', `const paths = [\n  // any API\n  /^\\/api\\/*/,\n];`, `match(/* any */ /a\\/*/);`])('reads past a regular expression that looks like it opens a comment or a text: %s', (written) => {
    expect(observedBy([`${written}\nconst { orders } = shopDb.tables;`], 'orders')).toEqual(['shopDb.tables.orders']);
  });

  it('takes a part out once, even when it is named after its own system', () => {
    expect(observedBy(`const { db } = db.tables;`, 'db')).toEqual(['db.tables.db']);
  });

  it('substitutes the systems a fact applies in', () => {
    const declaration = { pattern: 'an order', operation: 'Fact', facets: ['orders'] } as unknown as StepDeclaration;

    expect(withSourcesFollowed([declaration], [`const { orders } = shopDb.tables;`])[0]!.facets).toEqual(['shopDb.tables.orders']);
  });
});
