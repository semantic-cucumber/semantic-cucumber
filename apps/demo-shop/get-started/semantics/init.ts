import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';

const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root@localhost:3306/shop' })
  .withExternalApis({ mockUrl: process.env['MOCK_BASE_URL'] ?? 'http://localhost:8080' });

initSemantics({
  infra,
  actors: { customer: Customer },
});
