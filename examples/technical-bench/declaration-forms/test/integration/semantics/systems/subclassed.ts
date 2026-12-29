import { Systems, table } from '@semantic-cucumber/system';

import type { Row } from './row';

class Parcels extends Systems.SqlDatabase.with({ name: 'db:returns', tables: { rows: table<Row>('returns', { key: 'id' }) } }) {}
class Returns extends Parcels {
  // A field of its own bearing the name of another family's parts.
  readonly messages = { late: 'the parcel is late' };
}

export const returns = Returns.create();
