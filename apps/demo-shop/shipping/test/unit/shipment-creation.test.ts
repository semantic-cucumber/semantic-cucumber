import { describe, expect, it } from 'vitest';

import { shipConfirmedOrder } from '../../src/shipment-creation.ts';
import type { DeliveryAddress } from '../../src/shipment.ts';
import { home, InMemoryShipments, shipmentIn } from './in-memory-shipping.ts';

const order = { orderId: 'o-1', customer: 'alice@demo-shop.test' };

function addressBook(answer: () => Promise<DeliveryAddress | undefined>) {
  return { defaultAddressOf: answer };
}

describe('shipping a confirmed order', () => {
  it('creates a shipment to prepare, at the default address of the customer', async () => {
    const shipments = new InMemoryShipments();

    await shipConfirmedOrder(order, { shipments, addresses: addressBook(async () => home), newShipmentId: () => 's-1' });

    expect(shipments.shipments.get('s-1')).toEqual(shipmentIn('TO_PREPARE'));
  });

  it('creates it missing its address when the customer has none', async () => {
    const shipments = new InMemoryShipments();

    await shipConfirmedOrder(order, { shipments, addresses: addressBook(async () => undefined), newShipmentId: () => 's-1' });

    expect(shipments.shipments.get('s-1')).toMatchObject({ status: 'MISSING_ADDRESS', address: null });
  });

  it('creates it awaiting its address while customers cannot answer, so the order is not lost', async () => {
    const shipments = new InMemoryShipments();
    const down = addressBook(async () => {
      throw new Error('connection refused');
    });

    await shipConfirmedOrder(order, { shipments, addresses: down, newShipmentId: () => 's-1' });

    expect(shipments.shipments.get('s-1')).toMatchObject({ status: 'AWAITING_ADDRESS', address: null });
  });

  it('ships an order once, however many times its confirmation is delivered', async () => {
    const shipments = new InMemoryShipments();
    await shipments.insert(shipmentIn('TO_PREPARE'));

    const again = await shipConfirmedOrder(order, { shipments, addresses: addressBook(async () => home), newShipmentId: () => 's-2' });

    expect(again).toBeUndefined();
    expect(shipments.shipments.size).toBe(1);
  });
});
