import { derived, Systems, table, together } from '@semantic-cucumber/system';

import type { Row } from './row';

export const shelf = Systems.SqlDatabase.create({
  name: 'db:shelf',
  tables: {
    aliased: table<Row>('aliased', { key: 'id' }),
    bracketed: table<Row>('bracketed', { key: 'id' }),
    groupedFirst: table<Row>('grouped_first', { key: 'id' }),
    groupedSecond: table<Row>('grouped_second', { key: 'id' }),
    sliced: table<Row>('sliced', { key: 'id' }),
  },
});

export const groupedShelves = together('group', shelf.tables.groupedFirst, shelf.tables.groupedSecond);

export const slicedSkus = derived(shelf.tables.sliced.created, 'skus', (rows) => rows.map(({ sku }) => sku));
