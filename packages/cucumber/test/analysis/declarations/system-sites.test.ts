import { describe, expect, it } from 'vitest';
import { readSystemDeclarations, resolveSystemSites } from '../../../src/analysis/declarations/system-sites';

const systemsOf = (...files: [string, string][]) => resolveSystemSites(files.flatMap(([file, source]) => [readSystemDeclarations(file, source)]));

describe('the systems a project declares, as an editor leads to them', () => {
  it('a system created from its kind, with its canonical name and the line of its variable', () => {
    const source = [
      "import { Systems } from '@semantic-cucumber/system';",
      '',
      'export const carrier = Systems.ExternalApi.create({',
      "  backend: 'carrier',",
      "  name: 'labels',",
      '  operations: { createLabel: createALabel },',
      '});',
    ].join('\n');

    expect(systemsOf(['/p/carrier.ts', source])).toEqual([
      { variable: 'carrier', kind: 'ExternalApi', canonicalName: 'carrier:labels', operations: ['createLabel'], file: '/p/carrier.ts', line: 2 },
    ]);
  });

  it('an instance of a class built with its kind, even when the class lives in another file', () => {
    const declaration = ["class CustomersDb extends Systems.SqlDatabase.with({", "  name: 'db:customers',", '  tables: { customers: table(\'customers\') },', '}) {}'].join('\n');
    const instance = ['// export const ghost = CustomersDb.create();', 'export const customersDb = CustomersDb.create();'].join('\n');

    expect(systemsOf(['/p/db.ts', declaration], ['/p/index.ts', instance])).toEqual([
      { variable: 'customersDb', kind: 'SqlDatabase', canonicalName: 'db:customers', parts: ['tables.customers'], keylessParts: ['tables.customers'], file: '/p/index.ts', line: 1 },
    ]);
  });

  it('tells the tables and collections it knows to be declared without a key, whose rows are only created or removed', () => {
    const source = [
      'class ShopDb extends Systems.SqlDatabase.with({',
      "  name: 'db:shop',",
      '  tables: {',
      "    orders: table<OrderRow>('orders', { key: 'id' }),",
      "    events: table<EventRow>('audit.events'),",
      "    settings: table<{ key: string; value: string }>('settings', { where: { key: 'theme' } }),",
      "    labels: table<LabelRow>('labels', { columns: { key: 'label_key' } }),",
      "    carts: table<CartRow>('carts', { key }),",
      "    lines: table<LineRow>('lines', LINE_OPTIONS),",
      "    returns: table<ReturnRow>('returns', { ...KEYED_BY_ID, where: { open: true } }),",
      "    credits: table<CreditRow>('credits', { [KEY]: 'id' }),",
      '    refunds: REFUNDS,',
      '  },',
      "  collections: { notes: collection('notes', { key: ['shop', 'id'] }), logs: collection('logs') },",
      '}) {}',
      'export const shopDb = ShopDb.create();',
    ].join('\n');

    expect(systemsOf(['/p/shop.db.ts', source])).toEqual([expect.objectContaining({ variable: 'shopDb', keylessParts: ['tables.events', 'tables.settings', 'tables.labels', 'collections.logs'] })]);
  });

  it('climbs a chain of the project classes up to the kind', () => {
    const source = [
      "class Store extends Systems.Cache.with({ name: 'cache:sessions' }) {}",
      'class Sessions extends Store {}',
      'export const sessions = Sessions.create();',
    ].join('\n');

    expect(systemsOf(['/p/sessions.ts', source])).toEqual([{ variable: 'sessions', kind: 'Cache', canonicalName: 'cache:sessions', file: '/p/sessions.ts', line: 2 }]);
  });

  it('leaves out the instances of classes that lead to no system', () => {
    const source = ['class Helper extends Base {}', 'export const helper = new Helper();', 'export const clock = Clock.create();'].join('\n');

    expect(systemsOf(['/p/helper.ts', source])).toEqual([]);
  });

  it('the parts a system declares, its tables, collections and keys, however their names are written', () => {
    const source = [
      'export const shop = Systems.SqlDatabase.create({',
      "  name: 'db:shop',",
      "  tables: { orders: table<OrderRow>('orders', { key: 'id' }), 'order-lines': table('order_lines') },",
      "  collections: { carts: collection('carts') },",
      "  keys: { session: cacheKeys('session:*') },",
      '});',
    ].join('\n');

    expect(systemsOf(['/p/shop.ts', source])[0]?.parts).toEqual(['tables.orders', 'tables.order-lines', 'collections.carts', 'keys.session']);
  });

  it('the parts the class of an instance declares, up its chain', () => {
    const source = [
      "class Store extends Systems.DocumentDatabase.with({ name: 'db:store', collections: { carts: collection('carts') } }) {}",
      'class Carts extends Store {}',
      'export const carts = Carts.create();',
    ].join('\n');

    expect(systemsOf(['/p/carts.ts', source])[0]?.parts).toEqual(['collections.carts']);
  });

  it('an observable written by hand, with the family it says', () => {
    const source = [
      'class Outbox extends JournalObservable<Message> {',
      "  readonly semanticFamily = 'message' as const;",
      '}',
      'export const outbox = Outbox.create();',
    ].join('\n');

    expect(systemsOf(['/p/outbox.ts', source])).toEqual([{ variable: 'outbox', kind: 'Observable', family: 'message', file: '/p/outbox.ts', line: 3 }]);
  });
});
