import type { Shipment, ShipmentStore, ShippingEvent, ShippingEventPublisher } from '../../src/shipment.ts';

/** The store's contract kept in memory, so the use cases are tested without a database. */
export class InMemoryShipments implements ShipmentStore {
  readonly shipments = new Map<string, Shipment>();

  async insert(shipment: Shipment): Promise<void> {
    this.shipments.set(shipment.id, shipment);
  }

  async findById(shipmentId: string): Promise<Shipment | undefined> {
    return this.shipments.get(shipmentId);
  }

  async findByOrder(orderId: string): Promise<Shipment | undefined> {
    return [...this.shipments.values()].find((shipment) => shipment.orderId === orderId);
  }

  async findByTrackingNumber(trackingNumber: string): Promise<Shipment | undefined> {
    return [...this.shipments.values()].find((shipment) => shipment.trackingNumber === trackingNumber);
  }

  async update(shipment: Shipment): Promise<void> {
    this.shipments.set(shipment.id, shipment);
  }
}

export class RecordingPublisher implements ShippingEventPublisher {
  readonly published: ShippingEvent[] = [];

  async publish(event: ShippingEvent): Promise<void> {
    this.published.push(event);
  }
}

export const home = { line: '1 rue de la Paix', postalCode: '75002', city: 'Paris' };

export function shipmentIn(status: Shipment['status'], changes: Partial<Shipment> = {}): Shipment {
  return { id: 's-1', orderId: 'o-1', customer: 'alice@demo-shop.test', status, address: home, trackingNumber: null, ...changes };
}
