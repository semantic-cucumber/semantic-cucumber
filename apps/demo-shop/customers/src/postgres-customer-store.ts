import type { Pool } from 'pg';

import type { AccountStore, Address, AddressStore, Customer } from './customer.ts';
import { addressOfRow, customerOfRow, DELETED_NAME } from './customer-rows.ts';

const CUSTOMER_COLUMNS = 'id, email, name, password_hash, status, failed_logins, locked_until';
const ADDRESS_COLUMNS = 'id, customer_id, line, postal_code, city, preference';

export class PostgresCustomerStore implements AccountStore, AddressStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(customer: Customer): Promise<void> {
    await this.pool.query(
      `INSERT INTO customers (${CUSTOMER_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [customer.id, customer.email, customer.name, customer.passwordHash, customer.status, customer.failedLogins, customer.lockedUntil],
    );
  }

  findById(customerId: string): Promise<Customer | undefined> {
    return this.findOne('id', customerId);
  }

  findByEmail(email: string): Promise<Customer | undefined> {
    return this.findOne('email', email);
  }

  async recordLoginFailures(customerId: string, failedLogins: number, lockedUntil: number | null): Promise<void> {
    await this.pool.query('UPDATE customers SET failed_logins = $1, locked_until = $2 WHERE id = $3', [failedLogins, lockedUntil, customerId]);
  }

  async anonymize(customerId: string, anonymizedEmail: string): Promise<void> {
    await this.pool.query(
      "UPDATE customers SET email = $1, name = $2, password_hash = '', status = 'DELETED', failed_logins = 0, locked_until = NULL WHERE id = $3",
      [anonymizedEmail, DELETED_NAME, customerId],
    );
    await this.pool.query('DELETE FROM customer_addresses WHERE customer_id = $1', [customerId]);
  }

  async addressesOf(customerId: string): Promise<Address[]> {
    const result = await this.pool.query(`SELECT ${ADDRESS_COLUMNS} FROM customer_addresses WHERE customer_id = $1 ORDER BY id`, [customerId]);
    return result.rows.map(addressOfRow);
  }

  async insertAddress(address: Address): Promise<void> {
    await this.pool.query(
      `INSERT INTO customer_addresses (${ADDRESS_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6)`,
      [address.id, address.customerId, address.line, address.postalCode, address.city, address.preference],
    );
  }

  async makeDefault(customerId: string, addressId: string): Promise<void> {
    await this.pool.query(
      "UPDATE customer_addresses SET preference = CASE WHEN id = $1 THEN 'DEFAULT' ELSE 'OTHER' END WHERE customer_id = $2",
      [addressId, customerId],
    );
  }

  private async findOne(column: 'id' | 'email', value: string): Promise<Customer | undefined> {
    const result = await this.pool.query(`SELECT ${CUSTOMER_COLUMNS} FROM customers WHERE ${column} = $1`, [value]);
    return result.rows[0] === undefined ? undefined : customerOfRow(result.rows[0]);
  }
}
