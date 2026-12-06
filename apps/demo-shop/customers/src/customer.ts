export type CustomerStatus = 'ACTIVE' | 'DELETED';

export interface Customer {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string;
  readonly status: CustomerStatus;
  readonly failedLogins: number;
  /** Epoch milliseconds; null when the account is not locked. */
  readonly lockedUntil: number | null;
}

// A word, not a boolean: MySQL would read it back as 0/1 and Postgres as false/true.
export type AddressPreference = 'DEFAULT' | 'OTHER';

export interface Address {
  readonly id: string;
  readonly customerId: string;
  readonly line: string;
  readonly postalCode: string;
  readonly city: string;
  readonly preference: AddressPreference;
}

export type CustomerEvent =
  | { readonly type: 'CustomerRegistered'; readonly payload: { readonly customerId: string; readonly email: string; readonly name: string } }
  | { readonly type: 'CustomerDeleted'; readonly payload: { readonly customerId: string; readonly email: string } };

export interface CustomerEventPublisher {
  publish(event: CustomerEvent): Promise<void>;
}

export interface AccountStore {
  insert(customer: Customer): Promise<void>;
  findById(customerId: string): Promise<Customer | undefined>;
  findByEmail(email: string): Promise<Customer | undefined>;
  recordLoginFailures(customerId: string, failedLogins: number, lockedUntil: number | null): Promise<void>;
  /** Replaces what identifies the person and removes their addresses; the account row stays for the orders it placed. */
  anonymize(customerId: string, anonymizedEmail: string): Promise<void>;
}

export interface AddressStore {
  addressesOf(customerId: string): Promise<Address[]>;
  insertAddress(address: Address): Promise<void>;
  /** Makes this address the default one and every other address of the customer an ordinary one. */
  makeDefault(customerId: string, addressId: string): Promise<void>;
}
