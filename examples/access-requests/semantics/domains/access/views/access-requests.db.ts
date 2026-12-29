import { Systems, table } from '@semantic-cucumber/system';

export type AccessRequestRow = {
  id: string;
  order_id: string;
  status: string;
};

// A view per domain, never one database system per application: a global one
// would end up with everybody's reads.
class AccessRequests extends Systems.SqlDatabase.with({
  name: 'db:access_request',
  // The key decides what is measurable: without it there is no "same row", and
  // no `updated` facet.
  tables: {
    request: table<AccessRequestRow>('access_request', { key: 'id' }),
  },
}) {
  ofOrder(orderId: string): Promise<AccessRequestRow[]> {
    return this.driver.rows<AccessRequestRow>('access_request', { order_id: orderId });
  }

  // Written, never inferred: observing a table is no licence to erase it, and it
  // may hold what a Background seeded. The library only guarantees the call.
  reset(): Promise<void> {
    return this.driver.deleteAll('access_request');
  }
}

export const accessRequests = AccessRequests.create();
