import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

export default Systems.SqlDatabase.create({ name: 'db:ratings', tables: { rows: table<Row>('ratings', { key: 'id' }) } });
