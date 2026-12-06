import { Events } from '@semantic-cucumber/cucumber';

interface ParcelShipped {
  readonly orderId: string;
  readonly trackingNumber: string;
}

interface ParcelDelivered {
  readonly orderId: string;
}

// notifications relays these on `/live`. A push is named by what goes on the wire, not by shipping's bus event, or
// the cross-service map would link the storefront to shipping and skip the relay.
export const orderShipped = Events.message<ParcelShipped>({ topic: 'live', event: 'orderShipped' });

export const orderDelivered = Events.message<ParcelDelivered>({ topic: 'live', event: 'orderDelivered' });
