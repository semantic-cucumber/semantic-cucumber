import { callApi, type ApiResult } from './api';

const SHIPPING = '/api/shipping';

export type ShipmentStatus = 'TO_PREPARE' | 'AWAITING_ADDRESS' | 'MISSING_ADDRESS' | 'HANDED_OVER' | 'DELIVERED' | 'CANCELLED';

export interface Shipment {
  readonly id: string;
  readonly orderId: string;
  readonly status: ShipmentStatus;
  readonly trackingNumber: string | null;
}

export function shipmentOf(token: string | null, orderId: string): Promise<ApiResult<Shipment>> {
  return callApi({ method: 'GET', path: `${SHIPPING}/orders/${encodeURIComponent(orderId)}/shipment`, token });
}
