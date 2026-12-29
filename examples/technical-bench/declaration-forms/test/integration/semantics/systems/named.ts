import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

const COUPONS = 'db:coupons';

export const coupons = Systems.SqlDatabase.create({ name: COUPONS, tables: { rows: table<Row>('coupons', { key: 'id' }) } });
