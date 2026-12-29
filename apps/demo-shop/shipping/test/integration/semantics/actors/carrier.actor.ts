import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

// The token agreed with the carrier (docker-compose.yml, `x-carrier-webhook-token`).
const CARRIER_WEBHOOK_TOKEN = process.env['CARRIER_WEBHOOK_TOKEN'] ?? 'demo-carrier-token';

/** The carrier, calling back when a parcel is delivered. */
export class Carrier extends Actors.Webhook {
  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${CARRIER_WEBHOOK_TOKEN}` } };
  }
}
