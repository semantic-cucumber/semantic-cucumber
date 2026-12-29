import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

const stockHolds = Systems.SqlDatabase.create({ name: 'db:stock-holds', tables: { rows: table<Row>('stock_holds', { key: 'id' }) } });

export const reservations = stockHolds;
