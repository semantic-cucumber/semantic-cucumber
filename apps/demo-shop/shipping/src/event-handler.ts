import { stopShipmentOf } from './cancellation.ts';
import { shipConfirmedOrder, type ShipmentCreationDependencies } from './shipment-creation.ts';

/** What a consumed event led to, for the service's log. */
export type Handled = { readonly event: string; readonly outcome: string } | undefined;

// Events shipping has nothing to do with are skipped, not failed: the topics are shared.
export async function handleEvent(message: string, dependencies: ShipmentCreationDependencies): Promise<Handled> {
  const event = parseOrUndefined(message);
  if (typeof event !== 'object' || event === null) return undefined;
  const { type, payload } = event as { type?: unknown; payload?: Record<string, unknown> };
  if (typeof payload?.['orderId'] !== 'string') return undefined;
  const orderId = payload['orderId'];

  if (type === 'OrderConfirmed' && typeof payload['customer'] === 'string') {
    const shipment = await shipConfirmedOrder({ orderId, customer: payload['customer'] }, dependencies);
    return { event: `OrderConfirmed ${orderId}`, outcome: shipment?.status ?? 'ALREADY_SHIPPED' };
  }
  if (type === 'OrderCancelled') {
    return { event: `OrderCancelled ${orderId}`, outcome: await stopShipmentOf(orderId, dependencies.shipments) };
  }
  return undefined;
}

function parseOrUndefined(message: string): unknown {
  try {
    return JSON.parse(message);
  } catch {
    return undefined;
  }
}
