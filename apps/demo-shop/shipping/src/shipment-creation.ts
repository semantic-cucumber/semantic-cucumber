import type { AddressBook, Shipment, ShipmentStatus, ShipmentStore } from './shipment.ts';

export interface ShipmentCreationDependencies {
  readonly shipments: ShipmentStore;
  readonly addresses: AddressBook;
  readonly newShipmentId: () => string;
}

/**
 * One shipment per confirmed order, whatever happens to the address. The broker delivers at least once: an order
 * already shipped is not shipped twice. A customer without address leaves the shipment missing one; customers
 * unavailable leaves it awaiting one, to be asked again later rather than lost.
 */
export async function shipConfirmedOrder(
  order: { readonly orderId: string; readonly customer: string },
  dependencies: ShipmentCreationDependencies,
): Promise<Shipment | undefined> {
  if ((await dependencies.shipments.findByOrder(order.orderId)) !== undefined) return undefined;

  let status: ShipmentStatus = 'TO_PREPARE';
  let address = null;
  try {
    address = (await dependencies.addresses.defaultAddressOf(order.customer)) ?? null;
    if (address === null) status = 'MISSING_ADDRESS';
  } catch {
    status = 'AWAITING_ADDRESS';
  }

  const shipment: Shipment = { id: dependencies.newShipmentId(), ...order, status, address, trackingNumber: null };
  await dependencies.shipments.insert(shipment);
  return shipment;
}
