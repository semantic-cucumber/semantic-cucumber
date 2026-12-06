import { describe, expect, it } from 'vitest';

import { handleEvent } from '../../src/event-handler.ts';
import { home, InMemoryShipments, shipmentIn } from './in-memory-shipping.ts';

function shipping() {
  const shipments = new InMemoryShipments();
  return { shipments, deps: { shipments, addresses: { defaultAddressOf: async () => home }, newShipmentId: () => 's-1' } };
}

describe('the events shipping consumes', () => {
  it('ships an order inventory confirmed', async () => {
    const { shipments, deps } = shipping();
    const message = JSON.stringify({ type: 'OrderConfirmed', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 1 } });

    expect(await handleEvent(message, deps)).toEqual({ event: 'OrderConfirmed o-1', outcome: 'TO_PREPARE' });
    expect(shipments.shipments.get('s-1')?.status).toBe('TO_PREPARE');
  });

  it('stops the shipment of an order orders cancelled', async () => {
    const { shipments, deps } = shipping();
    await shipments.insert(shipmentIn('TO_PREPARE'));

    await handleEvent(JSON.stringify({ type: 'OrderCancelled', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test' } }), deps);

    expect(shipments.shipments.get('s-1')?.status).toBe('CANCELLED');
  });

  it.each([
    ['an event of another kind', JSON.stringify({ type: 'StockShortage', payload: { orderId: 'o-1' } })],
    ['a confirmation without customer', JSON.stringify({ type: 'OrderConfirmed', payload: { orderId: 'o-1' } })],
    ['a message that is not JSON', '{oops'],
  ])('skips %s', async (_label, message) => {
    const { shipments, deps } = shipping();
    expect(await handleEvent(message, deps)).toBeUndefined();
    expect(shipments.shipments.size).toBe(0);
  });
});
