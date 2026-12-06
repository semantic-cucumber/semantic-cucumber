import { randomUUID } from 'node:crypto';

import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

import { MySqlShipmentStore } from '../../src/mysql-shipment-store.ts';
import { PostgresShipmentStore } from '../../src/postgres-shipment-store.ts';
import type { Shipment, ShipmentStore } from '../../src/shipment.ts';

interface Fixture {
  readonly store: ShipmentStore;
  remove(shipmentId: string): Promise<void>;
  close(): Promise<void>;
}

// One suite, played against every adapter: a failure names the adapter that breaks the port.
function describeShipmentStoreContract(engine: string, databaseUrl: string | undefined, connect: (url: string) => Fixture): void {
  describe.skipIf(databaseUrl === undefined)(`the shipment store on ${engine}`, () => {
    const fixture = databaseUrl === undefined ? undefined : connect(databaseUrl);
    const inserted: string[] = [];

    afterEach(async () => {
      await Promise.all(inserted.splice(0).map((id) => fixture!.remove(id)));
    });

    afterAll(async () => {
      await fixture?.close();
    });

    async function insertedShipment(changes: Partial<Shipment> = {}): Promise<Shipment> {
      const id = randomUUID();
      const shipment: Shipment = {
        id,
        orderId: id,
        customer: 'alice@demo-shop.test',
        status: 'TO_PREPARE',
        address: { line: '1 rue de la Paix', postalCode: '75002', city: 'Paris' },
        trackingNumber: null,
        ...changes,
      };
      inserted.push(id);
      await fixture!.store.insert(shipment);
      return shipment;
    }

    it('finds a shipment by its id and by its order', async () => {
      const shipment = await insertedShipment();
      expect(await fixture!.store.findById(shipment.id)).toEqual(shipment);
      expect(await fixture!.store.findByOrder(shipment.orderId)).toEqual(shipment);
    });

    it('keeps a shipment without address', async () => {
      const shipment = await insertedShipment({ status: 'MISSING_ADDRESS', address: null });
      expect(await fixture!.store.findById(shipment.id)).toEqual(shipment);
    });

    it('records the tracking number and finds the shipment by it', async () => {
      const shipment = await insertedShipment();
      const trackingNumber = `TRK-${shipment.id.slice(0, 8)}`;

      await fixture!.store.update({ ...shipment, status: 'HANDED_OVER', trackingNumber });

      expect(await fixture!.store.findByTrackingNumber(trackingNumber)).toEqual({ ...shipment, status: 'HANDED_OVER', trackingNumber });
    });
  });
}

describeShipmentStoreContract('mysql', process.env['CONTRACT_MYSQL_URL'], (url) => {
  const pool = createPool(url);
  return { store: new MySqlShipmentStore(pool), remove: async (id) => void (await pool.execute('DELETE FROM shipments WHERE id = ?', [id])), close: () => pool.end() };
});

describeShipmentStoreContract('postgres', process.env['CONTRACT_POSTGRES_URL'], (url) => {
  const pool = new Pool({ connectionString: url });
  return { store: new PostgresShipmentStore(pool), remove: async (id) => void (await pool.query('DELETE FROM shipments WHERE id = $1', [id])), close: () => pool.end() };
});
