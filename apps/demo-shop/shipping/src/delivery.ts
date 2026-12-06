import type { Shipment, ShipmentStore, ShippingEventPublisher } from './shipment.ts';

export interface DeliveryDependencies {
  readonly shipments: ShipmentStore;
  readonly events: ShippingEventPublisher;
}

export async function confirmDelivery(trackingNumber: string, dependencies: DeliveryDependencies): Promise<Shipment | undefined> {
  const shipment = await dependencies.shipments.findByTrackingNumber(trackingNumber);
  if (shipment === undefined) return undefined;

  const delivered: Shipment = { ...shipment, status: 'DELIVERED' };
  await dependencies.shipments.update(delivered);
  await dependencies.events.publish({ type: 'OrderDelivered', payload: { orderId: shipment.orderId, customer: shipment.customer } });
  return delivered;
}
