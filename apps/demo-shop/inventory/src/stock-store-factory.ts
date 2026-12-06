import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { databaseEngineOf } from '../../shared/src/database-engine.ts';
import { MySqlStockStore } from './mysql-stock-store.ts';
import { PostgresStockStore } from './postgres-stock-store.ts';
import type { Restocking } from './restock.ts';
import type { StockStore } from './reserve-stock.ts';
import type { StockLevels } from './stock-levels.ts';

export function createStockStore(databaseUrl: string): StockStore & StockLevels & Restocking {
  switch (databaseEngineOf(databaseUrl)) {
    case 'mysql':
      return new MySqlStockStore(createPool(databaseUrl));
    case 'postgres':
      return new PostgresStockStore(new Pool({ connectionString: databaseUrl }));
  }
}
