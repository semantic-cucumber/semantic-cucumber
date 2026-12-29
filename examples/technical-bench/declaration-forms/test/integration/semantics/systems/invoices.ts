import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

export const ledger = Systems.SqlDatabase.create({ name: 'db:invoices', tables: { rows: table<Row>('invoices', { key: 'id' }) } });
