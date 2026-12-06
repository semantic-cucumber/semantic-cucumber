import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { databaseEngineOf } from '../../shared/src/database-engine.ts';
import { MySqlOrderStore } from './mysql-order-store.ts';
import type { IdempotentOrders, OrderHiding, OrderHistory, OrderLookup } from './order-transitions.ts';
import type { OrderStore } from './place-order.ts';
import { PostgresOrderStore } from './postgres-order-store.ts';

export function createOrderStore(databaseUrl: string): OrderStore & OrderLookup & OrderHiding & OrderHistory & IdempotentOrders {
  switch (databaseEngineOf(databaseUrl)) {
    case 'mysql':
      return new MySqlOrderStore(createPool(databaseUrl));
    case 'postgres':
      return new PostgresOrderStore(new Pool({ connectionString: databaseUrl }));
  }
}
