import type { Address, AddressPreference, Customer, CustomerStatus } from './customer.ts';

/** What an anonymized account is called: the name no longer says who it was. */
export const DELETED_NAME = 'Deleted customer';

// Both drivers hand rows as plain records; Postgres returns a BIGINT as a string, MySQL as a number.
export function customerOfRow(row: Record<string, unknown>): Customer {
  return {
    id: String(row['id']),
    email: String(row['email']),
    name: String(row['name']),
    passwordHash: String(row['password_hash']),
    status: row['status'] as CustomerStatus,
    failedLogins: Number(row['failed_logins']),
    lockedUntil: row['locked_until'] === null ? null : Number(row['locked_until']),
  };
}

export function addressOfRow(row: Record<string, unknown>): Address {
  return {
    id: String(row['id']),
    customerId: String(row['customer_id']),
    line: String(row['line']),
    postalCode: String(row['postal_code']),
    city: String(row['city']),
    preference: row['preference'] as AddressPreference,
  };
}
