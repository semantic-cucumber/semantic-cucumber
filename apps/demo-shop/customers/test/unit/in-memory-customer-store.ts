import type { AccountStore, Address, AddressStore, Customer, CustomerEvent, CustomerEventPublisher } from '../../src/customer.ts';

/** The stores' contract kept in memory, so the use cases are tested without a database. */
export class InMemoryCustomerStore implements AccountStore, AddressStore {
  readonly customers = new Map<string, Customer>();
  readonly addresses: Address[] = [];

  async insert(customer: Customer): Promise<void> {
    this.customers.set(customer.id, customer);
  }

  async findById(customerId: string): Promise<Customer | undefined> {
    return this.customers.get(customerId);
  }

  async findByEmail(email: string): Promise<Customer | undefined> {
    return [...this.customers.values()].find((customer) => customer.email === email);
  }

  async recordLoginFailures(customerId: string, failedLogins: number, lockedUntil: number | null): Promise<void> {
    this.update(customerId, { failedLogins, lockedUntil });
  }

  async anonymize(customerId: string, anonymizedEmail: string): Promise<void> {
    this.update(customerId, { email: anonymizedEmail, name: 'Deleted customer', passwordHash: '', status: 'DELETED' });
    this.addresses.splice(0, this.addresses.length, ...this.addresses.filter((address) => address.customerId !== customerId));
  }

  async addressesOf(customerId: string): Promise<Address[]> {
    return this.addresses.filter((address) => address.customerId === customerId);
  }

  async insertAddress(address: Address): Promise<void> {
    this.addresses.push(address);
  }

  async makeDefault(customerId: string, addressId: string): Promise<void> {
    this.addresses.forEach((address, index) => {
      if (address.customerId === customerId) {
        this.addresses[index] = { ...address, preference: address.id === addressId ? 'DEFAULT' : 'OTHER' };
      }
    });
  }

  private update(customerId: string, changes: Partial<Customer>): void {
    const customer = this.customers.get(customerId);
    if (customer !== undefined) this.customers.set(customerId, { ...customer, ...changes });
  }
}

export class RecordingPublisher implements CustomerEventPublisher {
  readonly published: CustomerEvent[] = [];

  async publish(event: CustomerEvent): Promise<void> {
    this.published.push(event);
  }
}
