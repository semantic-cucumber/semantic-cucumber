import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { claimsOf } from '../../shared/src/tokens.ts';
import { confirmDelivery } from './delivery.ts';
import { CarrierUnavailableError, handOver } from './dispatch.ts';
import type { Carrier, Shipment, ShipmentStore, ShippingEventPublisher } from './shipment.ts';

export interface ShippingDependencies {
  readonly shipments: ShipmentStore;
  readonly carrier: Carrier;
  readonly events: ShippingEventPublisher;
  readonly authSecret: string;
  /** The token the carrier presents on its webhooks, agreed with it out of band. */
  readonly carrierWebhookToken: string;
  readonly isConsuming: () => boolean;
}

const DISPATCH = /^\/shipments\/([^/]+)\/dispatch$/;
const ORDER_SHIPMENT = /^\/orders\/([^/]+)\/shipment$/;
const SHIPMENT = /^\/shipments\/([^/]+)$/;

export async function routeRequest(request: JsonRequest, dependencies: ShippingDependencies): Promise<JsonResponse> {
  const { method, path } = request;
  // Healthy only once the consumer receives its feeds: a test that publishes before would lose its event.
  if (method === 'GET' && path === '/health') {
    return dependencies.isConsuming() ? { status: 200, body: { status: 'UP' } } : { status: 503, body: { status: 'STARTING' } };
  }
  if (method === 'POST' && path === '/carrier-webhooks/delivered') return markDelivered(request, dependencies);

  const dispatch = method === 'POST' ? DISPATCH.exec(path) : null;
  if (dispatch) return dispatchShipment(request, dependencies, dispatch[1]);
  const tracking = method === 'GET' ? ORDER_SHIPMENT.exec(path) : null;
  if (tracking) return trackShipment(request, dependencies, tracking[1]);
  const reading = method === 'GET' ? SHIPMENT.exec(path) : null;
  if (reading) return showShipment(request, dependencies, reading[1]);

  return { status: 404, body: { error: `No route for ${method} ${path}.` } };
}

async function dispatchShipment(request: JsonRequest, dependencies: ShippingDependencies, shipmentId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'warehouse') return { status: 403, body: { error: 'Only the warehouse hands a parcel over.' } };

  try {
    const outcome = await handOver(shipmentId, dependencies);
    if ('shipment' in outcome) return { status: 200, body: shipmentView(outcome.shipment) };
    if (outcome.refused === 'NOT_FOUND') return { status: 404, body: { error: `No shipment ${shipmentId}.` } };
    if (outcome.refused === 'NOT_SERVED') return { status: 422, body: { error: `The carrier does not deliver the shipment ${shipmentId}.` } };
    return { status: 409, body: { error: `The shipment ${shipmentId} is not ready to be handed over.` } };
  } catch (error) {
    if (!(error instanceof CarrierUnavailableError)) throw error;
    return { status: 502, body: { error: error.message } };
  }
}

async function markDelivered(request: JsonRequest, dependencies: ShippingDependencies): Promise<JsonResponse> {
  if (request.authorization !== `Bearer ${dependencies.carrierWebhookToken}`) return { status: 401, body: { error: 'Unknown caller.' } };

  const trackingNumber = (request.body as { trackingNumber?: unknown } | undefined)?.trackingNumber;
  if (typeof trackingNumber !== 'string') return { status: 400, body: { error: 'trackingNumber is required.' } };

  const shipment = await confirmDelivery(trackingNumber, dependencies);
  return shipment === undefined ? { status: 404, body: { error: `No parcel ${trackingNumber}.` } } : { status: 200, body: shipmentView(shipment) };
}

// Another customer's order answers like an unknown one: the answer must not tell which orders exist.
async function trackShipment(request: JsonRequest, dependencies: ShippingDependencies, orderId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims?.kind !== 'customer') return { status: 401, body: { error: 'A signed-in customer is required.' } };

  const shipment = await dependencies.shipments.findByOrder(orderId);
  if (shipment?.customer !== claims.sub) return { status: 404, body: { error: `No shipment for the order ${orderId}.` } };
  return { status: 200, body: shipmentView(shipment) };
}

async function showShipment(request: JsonRequest, dependencies: ShippingDependencies, shipmentId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'warehouse') return { status: 403, body: { error: 'Only the warehouse reads a shipment.' } };

  const shipment = await dependencies.shipments.findById(shipmentId);
  return shipment === undefined ? { status: 404, body: { error: `No shipment ${shipmentId}.` } } : { status: 200, body: shipmentView(shipment) };
}

function shipmentView(shipment: Shipment) {
  return { id: shipment.id, orderId: shipment.orderId, status: shipment.status, trackingNumber: shipment.trackingNumber };
}
