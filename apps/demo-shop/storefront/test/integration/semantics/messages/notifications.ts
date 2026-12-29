import { Messages } from '@semantic-cucumber/cucumber';

interface ParcelShipped {
  readonly orderId: string;
  readonly trackingNumber: string;
}

interface ParcelDelivered {
  readonly orderId: string;
}

// notifications relays these on `/live`. A push is named by what goes on the wire, not by shipping's bus event, or
// the cross-service map would link the storefront to shipping and skip the relay.
export const orderShipped = Messages.create<ParcelShipped>({ topic: 'live', name: 'orderShipped' });

export const orderDelivered = Messages.create<ParcelDelivered>({ topic: 'live', name: 'orderDelivered' });
