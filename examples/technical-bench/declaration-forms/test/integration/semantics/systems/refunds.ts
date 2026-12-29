import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

export const ledger = Systems.SqlDatabase.create({ name: 'db:refunds', tables: { rows: table<Row>('refunds', { key: 'id' }) } });
