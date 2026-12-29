import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';

// The variables the suite already reads, with its own defaults.
const env = process.env;
const infra = back({ baseUrl: env.SHOP_API_URL ?? 'http://localhost:3000' })
  .withDatabase({
    url: `mysql://${env.SHOP_DB_USER ?? 'root'}@${env.SHOP_DB_HOST ?? 'localhost'}:${env.SHOP_DB_PORT ?? '3306'}/${env.SHOP_DB_NAME ?? 'shop'}`,
  })
  .withExternalApis({ mockUrl: env.WIREMOCK_URL ?? 'http://localhost:8080' });

// Also read by the suite, and matched to no connection: AUTH_SECRET
// Remove this warning once init.ts reads these variables.

initSemantics({
  infra,
  actors: { customer: Customer },
});
