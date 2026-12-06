import type { ShipmentStatus, ShipmentStore } from './shipment.ts';

const STOPPABLE: readonly ShipmentStatus[] = ['TO_PREPARE', 'AWAITING_ADDRESS', 'MISSING_ADDRESS'];

export type CancellationOutcome = 'CANCELLED' | 'ALREADY_HANDED_OVER' | 'NO_SHIPMENT';

// A parcel already with the carrier cannot be called back from here: the cancellation is only reported, and
// support settles it with the carrier.
export async function stopShipmentOf(orderId: string, shipments: ShipmentStore): Promise<CancellationOutcome> {
  const shipment = await shipments.findByOrder(orderId);
  if (shipment === undefined) return 'NO_SHIPMENT';
  if (!STOPPABLE.includes(shipment.status)) return 'ALREADY_HANDED_OVER';

  await shipments.update({ ...shipment, status: 'CANCELLED' });
  return 'CANCELLED';
}
