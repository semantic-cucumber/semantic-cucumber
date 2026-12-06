import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';

// Configuration only: the library builds and registers the drivers, so no driver
// is ever imported by the corpus.
const infra = back({ baseUrl: process.env['API_BASE_URL'] ?? 'http://localhost:8080' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://test:test@localhost:3306/accesses' })
  .withApi({ baseUrl: process.env['MOCK_BASE_URL'] ?? 'http://localhost:8081' });

// One call, because it fixes an order nothing else checked: each actor key becomes a
// placeholder type (`{customer}`, and `{actor}` for any of them). The views reset
// themselves before each scenario: a forgotten `Before` hook leaks and stays green.
initSemantics({
  actors: { customer: Customer },
  infra,
  diagnostics: true,
});
