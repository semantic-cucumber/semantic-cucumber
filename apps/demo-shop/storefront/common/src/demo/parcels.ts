import type { ParcelNews } from '../live';
import type { DemoDatabase, DemoShipment } from './database';

/** A tracking number of the demo's carrier: the same for a parcel each time it is asked. */
export function trackingNumberOf(shipment: DemoShipment): string {
  let sum = 0;
  for (const character of shipment.id) sum = (sum * 31 + character.charCodeAt(0)) % 100_000_000;
  return `DS${String(sum).padStart(8, '0')}`;
}

/**
 * Moves every parcel whose time has come: a parcel being prepared leaves, a parcel on its way arrives. A parcel
 * late by both steps goes through both, so a visitor coming back after a while finds it delivered.
 */
export function advanceParcels(database: DemoDatabase, now: number): ParcelNews[] {
  const news: ParcelNews[] = [];
  for (const shipment of database.shipments) {
    if (shipment.status === 'TO_PREPARE' && now >= shipment.dueToShipAt) {
      shipment.status = 'HANDED_OVER';
      shipment.trackingNumber = trackingNumberOf(shipment);
      news.push({ kind: 'shipped', orderId: shipment.orderId, trackingNumber: shipment.trackingNumber });
    }
    if (shipment.status === 'HANDED_OVER' && now >= shipment.dueToArriveAt) {
      shipment.status = 'DELIVERED';
      news.push({ kind: 'delivered', orderId: shipment.orderId });
    }
  }
  return news;
}
