import type { AccountStore, Customer, CustomerEventPublisher } from './customer.ts';

export interface AccountDeletionDependencies {
  readonly accounts: AccountStore;
  readonly events: CustomerEventPublisher;
}

/** An address that can never receive a mail, unique per account so the e-mail column stays unique. */
export function anonymizedEmailOf(customerId: string): string {
  return `deleted-${customerId}@anonymized.invalid`;
}

// The account row is kept, anonymized, because past orders still refer to it. The event carries the e-mail the
// customer had, the only way left to confirm the deletion to them.
export async function deleteAccount(customer: Customer, dependencies: AccountDeletionDependencies): Promise<void> {
  await dependencies.accounts.anonymize(customer.id, anonymizedEmailOf(customer.id));
  await dependencies.events.publish({
    type: 'CustomerDeleted',
    payload: { customerId: customer.id, email: customer.email },
  });
}
