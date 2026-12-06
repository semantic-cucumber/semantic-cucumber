import { describe, expect, it } from 'vitest';

import { CarrierUnavailableError, handOver } from '../../src/dispatch.ts';
import { DestinationNotServedError } from '../../src/shipment.ts';
import { InMemoryShipments, RecordingPublisher, shipmentIn } from './in-memory-shipping.ts';

async function warehouse(status: Parameters<typeof shipmentIn>[0], createLabel: () => Promise<string> = async () => 'TRK-1') {
  const shipments = new InMemoryShipments();
  await shipments.insert(shipmentIn(status));
  const events = new RecordingPublisher();
  return { shipments, events, deps: { shipments, events, carrier: { createLabel } } };
}

describe('handing a parcel over to the carrier', () => {
  it('records the tracking number the carrier gives, and announces the order shipped', async () => {
    const { shipments, events, deps } = await warehouse('TO_PREPARE');

    await handOver('s-1', deps);

    expect(shipments.shipments.get('s-1')).toMatchObject({ status: 'HANDED_OVER', trackingNumber: 'TRK-1' });
    expect(events.published).toEqual([{ type: 'OrderShipped', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', trackingNumber: 'TRK-1' } }]);
  });

  it('leaves the shipment to prepare and announces nothing while the carrier cannot answer', async () => {
    const { shipments, events, deps } = await warehouse('TO_PREPARE', async () => {
      throw new Error('carrier down');
    });

    await expect(handOver('s-1', deps)).rejects.toBeInstanceOf(CarrierUnavailableError);
    expect(shipments.shipments.get('s-1')?.status).toBe('TO_PREPARE');
    expect(events.published).toEqual([]);
  });

  it('leaves the shipment to prepare when the carrier does not deliver its city, an answer rather than a failure', async () => {
    const { shipments, events, deps } = await warehouse('TO_PREPARE', async () => {
      throw new DestinationNotServedError('Ajaccio');
    });

    expect(await handOver('s-1', deps)).toEqual({ refused: 'NOT_SERVED' });
    expect(shipments.shipments.get('s-1')?.status).toBe('TO_PREPARE');
    expect(events.published).toEqual([]);
  });

  it.each(['MISSING_ADDRESS', 'HANDED_OVER', 'CANCELLED'] as const)('refuses a shipment %s', async (status) => {
    const { deps } = await warehouse(status);
    expect(await handOver('s-1', deps)).toEqual({ refused: 'NOT_READY' });
  });

  it('refuses an unknown shipment', async () => {
    const { deps } = await warehouse('TO_PREPARE');
    expect(await handOver('s-404', deps)).toEqual({ refused: 'NOT_FOUND' });
  });
});
