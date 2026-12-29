import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

const declareLog = (name: string, sqlTable: string) => Systems.SqlDatabase.create({ name, tables: { rows: table<Row>(sqlTable, { key: 'id' }) } });

export const reviews = declareLog('db:reviews', 'reviews');
