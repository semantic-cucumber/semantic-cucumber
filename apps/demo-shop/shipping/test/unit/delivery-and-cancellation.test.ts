import { describe, expect, it } from 'vitest';

import { stopShipmentOf } from '../../src/cancellation.ts';
import { confirmDelivery } from '../../src/delivery.ts';
import { InMemoryShipments, RecordingPublisher, shipmentIn } from './in-memory-shipping.ts';

describe('a delivery the carrier reports', () => {
  it('marks the parcel delivered and announces it', async () => {
    const shipments = new InMemoryShipments();
    await shipments.insert(shipmentIn('HANDED_OVER', { trackingNumber: 'TRK-1' }));
    const events = new RecordingPublisher();

    await confirmDelivery('TRK-1', { shipments, events });

    expect(shipments.shipments.get('s-1')?.status).toBe('DELIVERED');
    expect(events.published).toEqual([{ type: 'OrderDelivered', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test' } }]);
  });

  it('changes nothing for a tracking number shipping does not know', async () => {
    const events = new RecordingPublisher();
    expect(await confirmDelivery('TRK-404', { shipments: new InMemoryShipments(), events })).toBeUndefined();
    expect(events.published).toEqual([]);
  });
});

describe('the cancellation of an order', () => {
  it.each(['TO_PREPARE', 'AWAITING_ADDRESS', 'MISSING_ADDRESS'] as const)('stops a shipment %s', async (status) => {
    const shipments = new InMemoryShipments();
    await shipments.insert(shipmentIn(status));

    expect(await stopShipmentOf('o-1', shipments)).toBe('CANCELLED');
    expect(shipments.shipments.get('s-1')?.status).toBe('CANCELLED');
  });

  it('leaves a parcel already with the carrier as it is', async () => {
    const shipments = new InMemoryShipments();
    await shipments.insert(shipmentIn('HANDED_OVER'));

    expect(await stopShipmentOf('o-1', shipments)).toBe('ALREADY_HANDED_OVER');
    expect(shipments.shipments.get('s-1')?.status).toBe('HANDED_OVER');
  });

  it('has nothing to stop for an order never shipped', async () => {
    expect(await stopShipmentOf('o-1', new InMemoryShipments())).toBe('NO_SHIPMENT');
  });
});
