import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

export const wishlists = Systems.SqlDatabase.create({ name: 'db:wishlists', tables: { rows: table<Row>('wishlists', { key: 'id' }) } });
