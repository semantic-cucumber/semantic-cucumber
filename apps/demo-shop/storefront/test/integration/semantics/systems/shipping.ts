import { Operation, Systems } from '@semantic-cucumber/system';

const shipmentOfOrder = Operation.query({
  description: 'Track the parcel of an order',
  match: { method: 'GET', path: '/orders/:orderId/shipment' },
});

export const shipping = Systems.ExternalAPI.create({ name: 'shipping', operations: { shipmentOfOrder } });
