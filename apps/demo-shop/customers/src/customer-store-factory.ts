import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { databaseEngineOf } from '../../shared/src/database-engine.ts';
import type { AccountStore, AddressStore } from './customer.ts';
import { MySqlCustomerStore } from './mysql-customer-store.ts';
import { PostgresCustomerStore } from './postgres-customer-store.ts';

export function createCustomerStore(databaseUrl: string): AccountStore & AddressStore {
  switch (databaseEngineOf(databaseUrl)) {
    case 'mysql':
      return new MySqlCustomerStore(createPool(databaseUrl));
    case 'postgres':
      return new PostgresCustomerStore(new Pool({ connectionString: databaseUrl }));
  }
}
