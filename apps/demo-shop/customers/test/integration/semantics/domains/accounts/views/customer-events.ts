import { Systems, topic } from '@semantic-cucumber/system';

export type CustomerEvent =
  | { type: 'CustomerRegistered'; payload: { customerId: string; email: string; name: string } }
  | { type: 'CustomerDeleted'; payload: { customerId: string; email: string } };

/** What customers announces to the other services on the `customers` topic. */
export const customerEvents = Systems.MessageBus.create({
  name: 'bus:customers',
  topics: { customers: topic<CustomerEvent>('customers') },
});
