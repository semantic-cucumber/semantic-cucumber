import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { databaseEngineOf } from '../../shared/src/database-engine.ts';
import { MySqlShipmentStore } from './mysql-shipment-store.ts';
import { PostgresShipmentStore } from './postgres-shipment-store.ts';
import type { ShipmentStore } from './shipment.ts';

export function createShipmentStore(databaseUrl: string): ShipmentStore {
  switch (databaseEngineOf(databaseUrl)) {
    case 'mysql':
      return new MySqlShipmentStore(createPool(databaseUrl));
    case 'postgres':
      return new PostgresShipmentStore(new Pool({ connectionString: databaseUrl }));
  }
}
