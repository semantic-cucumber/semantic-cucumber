import { DestinationNotServedError, type Carrier, type Shipment, type ShipmentStore, type ShippingEventPublisher } from './shipment.ts';

export interface DispatchDependencies {
  readonly shipments: ShipmentStore;
  readonly carrier: Carrier;
  readonly events: ShippingEventPublisher;
}

export class CarrierUnavailableError extends Error {
  constructor(cause: unknown) {
    super('the carrier could not create the label', { cause });
  }
}

export type DispatchOutcome = { readonly shipment: Shipment } | { readonly refused: 'NOT_FOUND' | 'NOT_READY' | 'NOT_SERVED' };

// Only a shipment ready to prepare is handed over. The label comes first: without its tracking number, a parcel
// marked as handed over could never be followed.
export async function handOver(shipmentId: string, dependencies: DispatchDependencies): Promise<DispatchOutcome> {
  const shipment = await dependencies.shipments.findById(shipmentId);
  if (shipment === undefined) return { refused: 'NOT_FOUND' };
  if (shipment.status !== 'TO_PREPARE') return { refused: 'NOT_READY' };

  let trackingNumber: string;
  try {
    trackingNumber = await dependencies.carrier.createLabel(shipment);
  } catch (error) {
    // The parcel stays to prepare, to be sent another way: the carrier answered, it did not fail.
    if (error instanceof DestinationNotServedError) return { refused: 'NOT_SERVED' };
    throw new CarrierUnavailableError(error);
  }

  const handedOver: Shipment = { ...shipment, status: 'HANDED_OVER', trackingNumber };
  await dependencies.shipments.update(handedOver);
  await dependencies.events.publish({
    type: 'OrderShipped',
    payload: { orderId: shipment.orderId, customer: shipment.customer, trackingNumber },
  });
  return { shipment: handedOver };
}
