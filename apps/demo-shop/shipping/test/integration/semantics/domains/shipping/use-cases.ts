import { UseCases } from '@semantic-cucumber/cucumber';

import { orderConfirmed } from '../../messages/inventory';
import { orderCancelled } from '../../messages/orders';

export type ShipmentView = { id: string; orderId: string; status: string; trackingNumber: string | null };

export const handOver = UseCases.create({
  description: 'Hand a parcel over to the carrier',
  http: {
    route: { method: 'POST', path: '/shipments/:id/dispatch' },
    access: 'restricted',
    exec: (http, { shipmentId }: { shipmentId: string }) => http.call({ params: { id: shipmentId } }),
  },
});

export const reportDelivery = UseCases.create({
  description: 'Report a parcel delivered',
  http: {
    route: { method: 'POST', path: '/carrier-webhooks/delivered' },
    access: 'authenticated',
    exec: (http, { trackingNumber }: { trackingNumber: string }) => http.call({ body: { trackingNumber } }),
  },
});

export const trackParcel = UseCases.create({
  description: 'Track the parcel of an order',
  http: {
    route: { method: 'GET', path: '/orders/:orderId/shipment' },
    access: 'restricted',
    exec: (http, { orderId }: { orderId: string }) => http.call<ShipmentView>({ params: { orderId } }),
  },
});

export const prepareShipment = UseCases.create({
  description: 'Prepare the shipment of a confirmed order',
  message: orderConfirmed,
});

export const stopShipment = UseCases.create({
  description: 'Stop the shipment of a cancelled order',
  message: orderCancelled,
});
