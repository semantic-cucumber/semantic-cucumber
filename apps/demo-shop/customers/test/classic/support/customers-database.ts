import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';

import { hashPassword } from '../../../src/passwords.ts';

export type CustomerRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  status: string;
  failed_logins: number;
  locked_until: number | string | null;
};

export type AddressRow = { id: string; customer_id: string; line: string; postal_code: string; city: string; preference: string };

const FIFTEEN_MINUTES_MILLISECONDS = 15 * 60 * 1000;

export class CustomersDatabase {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = createPool(databaseUrl);
  }

  async deleteEverything(): Promise<void> {
    await this.query('DELETE FROM customer_addresses');
    await this.query('DELETE FROM customers');
  }

  async hasAccount(id: string, email: string, name: string, password: string): Promise<void> {
    await this.insertCustomer(id, email, name, hashPassword(password), 'ACTIVE');
  }

  /** The account as customers leaves it after a deletion: anonymized, unable to sign in. */
  async hasDeletedAccount(id: string): Promise<void> {
    await this.insertCustomer(id, `deleted-${id}@anonymized.invalid`, 'Deleted customer', '', 'DELETED');
  }

  /** What five failed sign-ins in a row leave: the account locked for fifteen minutes from now. */
  async lock(id: string): Promise<void> {
    await this.query('UPDATE customers SET failed_logins = 0, locked_until = ? WHERE id = ?', [Date.now() + FIFTEEN_MINUTES_MILLISECONDS, id]);
  }

  async hasAddress(id: string, customerId: string, city: string, preference: 'DEFAULT' | 'OTHER'): Promise<void> {
    await this.query(
      'INSERT INTO customer_addresses (id, customer_id, line, postal_code, city, preference) VALUES (?, ?, ?, ?, ?, ?)',
      [id, customerId, '1 rue de la Paix', '75002', city, preference],
    );
  }

  readCustomers(): Promise<CustomerRow[]> {
    return this.query<CustomerRow>('SELECT id, email, name, password_hash, status, failed_logins, locked_until FROM customers ORDER BY id');
  }

  readAddresses(): Promise<AddressRow[]> {
    return this.query<AddressRow>('SELECT id, customer_id, line, postal_code, city, preference FROM customer_addresses ORDER BY id');
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  private async insertCustomer(id: string, email: string, name: string, passwordHash: string, status: string): Promise<void> {
    await this.query('INSERT INTO customers (id, email, name, password_hash, status, failed_logins) VALUES (?, ?, ?, ?, ?, 0)', [
      id,
      email,
      name,
      passwordHash,
      status,
    ]);
  }

  private async query<Row>(statement: string, parameters: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(statement, parameters);
    return rows as Row[];
  }
}
