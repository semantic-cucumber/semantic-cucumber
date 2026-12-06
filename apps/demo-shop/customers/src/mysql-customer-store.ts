import type { Pool, RowDataPacket } from 'mysql2/promise';

import type { AccountStore, Address, AddressStore, Customer } from './customer.ts';
import { addressOfRow, customerOfRow, DELETED_NAME } from './customer-rows.ts';

const CUSTOMER_COLUMNS = 'id, email, name, password_hash, status, failed_logins, locked_until';
const ADDRESS_COLUMNS = 'id, customer_id, line, postal_code, city, preference';

export class MySqlCustomerStore implements AccountStore, AddressStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(customer: Customer): Promise<void> {
    await this.pool.execute(
      `INSERT INTO customers (${CUSTOMER_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
    await this.pool.execute('UPDATE customers SET failed_logins = ?, locked_until = ? WHERE id = ?', [failedLogins, lockedUntil, customerId]);
  }

  async anonymize(customerId: string, anonymizedEmail: string): Promise<void> {
    await this.pool.execute(
      "UPDATE customers SET email = ?, name = ?, password_hash = '', status = 'DELETED', failed_logins = 0, locked_until = NULL WHERE id = ?",
      [anonymizedEmail, DELETED_NAME, customerId],
    );
    await this.pool.execute('DELETE FROM customer_addresses WHERE customer_id = ?', [customerId]);
  }

  async addressesOf(customerId: string): Promise<Address[]> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT ${ADDRESS_COLUMNS} FROM customer_addresses WHERE customer_id = ? ORDER BY id`,
      [customerId],
    );
    return rows.map(addressOfRow);
  }

  async insertAddress(address: Address): Promise<void> {
    await this.pool.execute(
      `INSERT INTO customer_addresses (${ADDRESS_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`,
      [address.id, address.customerId, address.line, address.postalCode, address.city, address.preference],
    );
  }

  async makeDefault(customerId: string, addressId: string): Promise<void> {
    await this.pool.execute(
      "UPDATE customer_addresses SET preference = CASE WHEN id = ? THEN 'DEFAULT' ELSE 'OTHER' END WHERE customer_id = ?",
      [addressId, customerId],
    );
  }

  private async findOne(column: 'id' | 'email', value: string): Promise<Customer | undefined> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(`SELECT ${CUSTOMER_COLUMNS} FROM customers WHERE ${column} = ?`, [value]);
    return rows[0] === undefined ? undefined : customerOfRow(rows[0]);
  }
}
