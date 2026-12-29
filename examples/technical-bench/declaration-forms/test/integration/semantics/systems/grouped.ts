import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

export const stores = { vouchers: Systems.SqlDatabase.create({ name: 'db:vouchers', tables: { rows: table<Row>('vouchers', { key: 'id' }) } }) };
