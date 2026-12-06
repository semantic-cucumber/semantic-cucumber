import { describe, expect, it } from 'vitest';

import { signToken } from '../../../shared/src/tokens.ts';
import { routeRequest } from '../../src/routes.ts';
import { DestinationNotServedError } from '../../src/shipment.ts';
import { InMemoryShipments, RecordingPublisher, shipmentIn } from './in-memory-shipping.ts';

const authSecret = 'secret';
const asWarehouse = `Bearer ${signToken({ kind: 'warehouse', sub: 'will@staff.demo-shop.test' }, authSecret)}`;
const asAlice = `Bearer ${signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, authSecret)}`;
const asBob = `Bearer ${signToken({ kind: 'customer', sub: 'bob@demo-shop.test' }, authSecret)}`;
const asCarrier = 'Bearer carrier-token';

async function warehouse(consuming = true, createLabel: () => Promise<string> = async () => 'TRK-1') {
  const shipments = new InMemoryShipments();
  await shipments.insert(shipmentIn('TO_PREPARE'));
  await shipments.insert(shipmentIn('HANDED_OVER', { id: 's-2', orderId: 'o-2', trackingNumber: 'TRK-2' }));
  const dependencies = {
    shipments,
    carrier: { createLabel },
    events: new RecordingPublisher(),
    authSecret,
    carrierWebhookToken: 'carrier-token',
    isConsuming: () => consuming,
  };
  const call = (method: string, path: string, authorization?: string, body?: unknown) => routeRequest({ method, path, authorization, body }, dependencies);
  return { shipments, call };
}

describe('the shipping HTTP routes', () => {
  it('is healthy only once it consumes its feeds', async () => {
    expect((await (await warehouse(false)).call('GET', '/health')).status).toBe(503);
    expect((await (await warehouse(true)).call('GET', '/health')).status).toBe(200);
  });

  it('lets the warehouse hand a parcel over', async () => {
    const { call } = await warehouse();
    expect(await call('POST', '/shipments/s-1/dispatch', asWarehouse)).toEqual({
      status: 200,
      body: { id: 's-1', orderId: 'o-1', status: 'HANDED_OVER', trackingNumber: 'TRK-1' },
    });
  });

  it('lets the warehouse read a shipment', async () => {
    const { call } = await warehouse();
    expect(await call('GET', '/shipments/s-2', asWarehouse)).toEqual({
      status: 200,
      body: { id: 's-2', orderId: 'o-2', status: 'HANDED_OVER', trackingNumber: 'TRK-2' },
    });
  });

  it('answers a shipment read with 401 without a token, 403 to a customer, 404 when unknown', async () => {
    const { call } = await warehouse();
    expect((await call('GET', '/shipments/s-2')).status).toBe(401);
    expect((await call('GET', '/shipments/s-2', asAlice)).status).toBe(403);
    expect((await call('GET', '/shipments/s-404', asWarehouse)).status).toBe(404);
  });

  it('answers 422 when the carrier does not deliver the city of the shipment', async () => {
    const { call } = await warehouse(true, async () => {
      throw new DestinationNotServedError('Ajaccio');
    });
    expect((await call('POST', '/shipments/s-1/dispatch', asWarehouse)).status).toBe(422);
  });

  it('answers 401 without a token, 403 to a customer, 404 and 409 for a shipment unknown or not ready', async () => {
    const { call } = await warehouse();
    expect((await call('POST', '/shipments/s-1/dispatch')).status).toBe(401);
    expect((await call('POST', '/shipments/s-1/dispatch', asAlice)).status).toBe(403);
    expect((await call('POST', '/shipments/s-404/dispatch', asWarehouse)).status).toBe(404);
    expect((await call('POST', '/shipments/s-2/dispatch', asWarehouse)).status).toBe(409);
  });

  it('takes the delivery the carrier reports with its token, and refuses it without', async () => {
    const { shipments, call } = await warehouse();

    expect((await call('POST', '/carrier-webhooks/delivered', 'Bearer forged', { trackingNumber: 'TRK-2' })).status).toBe(401);
    expect(shipments.shipments.get('s-2')?.status).toBe('HANDED_OVER');
    expect((await call('POST', '/carrier-webhooks/delivered', asCarrier, { trackingNumber: 'TRK-2' })).status).toBe(200);
    expect(shipments.shipments.get('s-2')?.status).toBe('DELIVERED');
  });

  it("shows a customer the shipment of their order, and another customer's as unknown", async () => {
    const { call } = await warehouse();
    expect((await call('GET', '/orders/o-1/shipment', asAlice)).status).toBe(200);
    expect((await call('GET', '/orders/o-1/shipment', asBob)).status).toBe(404);
    expect((await call('GET', '/orders/o-1/shipment')).status).toBe(401);
  });
});
