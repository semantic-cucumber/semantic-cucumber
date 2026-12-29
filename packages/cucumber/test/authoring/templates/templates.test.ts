import { describe, expect, it } from 'vitest';
import { actorSource, databaseViewSource, pageSource, systemSource, tableParts } from '../../../src/authoring/templates/templates';

describe('the generated sources', () => {
  it('declares an actor as a class of its kind', () => {
    expect(actorSource('catalog merchandiser', 'Human', 'back')).toBe(
      "import { Actors } from '@semantic-cucumber/cucumber';\n\nexport class CatalogMerchandiser extends Actors.Human {}\n",
    );
  });

  it('declares a system without behaviour with create, its name written once', () => {
    const source = systemSource('order-api', 'ExternalApi', false, '  ');
    expect(source).toContain('export const orderApi = Systems.ExternalApi.create({');
    expect(source).toContain("  name: 'order-api',\n  operations: {},");
    expect(source.match(/order-api/g)).toHaveLength(1);
  });

  it('declares a system with behaviour as a subclass of with, a mailbox as any other system', () => {
    expect(systemSource('order-api', 'ExternalApi', true, '  ')).toContain('class OrderApi extends Systems.ExternalApi.with({');
    const mailbox = systemSource('outbox', 'Mailbox', true, '    ');
    expect(mailbox).toContain('class Outbox extends Systems.Mailbox.with({\n    name: \'outbox\',');
    expect(mailbox).toContain('export const outbox = Outbox.create();');
  });

  it('declares a mailbox without behaviour in one create call', () => {
    const mailbox = systemSource('outbox', 'Mailbox', false, '  ');
    expect(mailbox).toContain('export const outbox = Systems.Mailbox.create({');
    expect(mailbox).not.toContain('class Outbox');
  });

  it('keeps a qualified table name in SQL only', () => {
    expect(tableParts('audit.order_events')).toEqual({
      rowType: 'OrderEventsRow',
      key: 'orderEvents',
      declaration: "orderEvents: table<OrderEventsRow>('audit.order_events')",
    });
  });

  it('declares a database view without a reset: deleting is written by the project', () => {
    const source = databaseViewSource('orders', 'orders', '  ');
    expect(source).toContain("class OrdersDb extends Systems.SqlDatabase.with({\n  name: 'db:orders',\n  tables: {\n    orders: table<OrdersRow>('orders'),\n  },\n}) {}");
    expect(source).toContain('export const ordersDb = OrdersDb.create();');
    expect(source).not.toContain('reset');
  });

  it('declares a document view with its collections, on the database it names', () => {
    const source = databaseViewSource('products', 'products', '  ', 'mongo', 'documents');
    expect(source).toContain("import { Systems, collection } from '@semantic-cucumber/system';");
    expect(source).toContain("Systems.DocumentDatabase.with({\n  name: 'db:products',\n  database: 'documents',\n  collections: {\n    products: collection<ProductsRow>('products'),\n  },");
  });

  it('declares a page with its route, its scope, who may see it and a label for description', () => {
    const source = pageSource('task detail', '/tasks/:id', { css: 'main' }, { access: 'authenticated' }, '  ');
    expect(source).toContain("import { UI } from '@semantic-cucumber/cucumber';");
    expect(source).toContain(
      "export const TaskDetailPage = UI.page({\n  route: '/tasks/:id',\n  scope: UI.by.css('main'),\n  access: 'authenticated',\n  description: 'Task detail',\n  elements: {},\n});",
    );
  });

  it('declares a page shown on the whole screen, importing UI alone', () => {
    const source = pageSource('sign in', '/sign-in', { wholeScreen: true }, { access: 'public' }, '  ');
    expect(source).toContain("import { UI } from '@semantic-cucumber/cucumber';");
    expect(source).toContain("  route: '/sign-in',\n  scope: UI.wholeScreen,\n");
  });

  // A selector often holds quotes: written as is, it would end the string and the page would not compile.
  it('writes the quotes and backslashes of a scope so that the page compiles', () => {
    expect(pageSource('cart', '/cart', { css: "[data-testid='cart'] .lines\\:first" }, { access: 'public' }, '  ')).toContain(
      "  scope: UI.by.css('[data-testid=\\'cart\\'] .lines\\\\:first'),\n",
    );
  });
});
