export const SHOP_INIT = `import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { Merchandiser } from './actors/merchandiser.actor';

const infra = back({ baseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000' });

initSemantics({
  infra,
  actors: { customer: Customer, merchandiser: Merchandiser },
});
`;

export const CUSTOMER_ACTOR = `import { Actors } from '@semantic-cucumber/cucumber';

export class Customer extends Actors.Human {}
`;

export const MERCHANDISER_ACTOR = `import { Actors } from '@semantic-cucumber/cucumber';

export class Merchandiser extends Actors.Human {}
`;

export const ORDERING_USE_CASES = `import { UseCases } from '@semantic-cucumber/cucumber';

export const listOrders = UseCases.create({
    description: 'List the orders',
    http: {
        route: { method: 'GET', path: '/orders' },
        access: 'authenticated',

        exec: (http) => http.call(),
    },
});
`;

export const INVENTORY_EVENTS = `import { Messages } from '@semantic-cucumber/cucumber';

export interface StockShortage {
  sku: string;
}

export const stockShortage = Messages.create<StockShortage>({ topic: 'inventory', name: 'StockShortage' });
`;

export const OPEN_API = JSON.stringify({
  openapi: '3.0.0',
  info: { title: 'shop', version: '1' },
  paths: {
    '/orders': { get: { responses: {} }, post: { responses: {} } },
    '/orders/{id}': { delete: { responses: {} } },
  },
});

/** A suite with two actors, a domain of use cases, an event, its features in two domains, and an OpenAPI document. */
export const SHOP: Readonly<Record<string, string>> = {
  'package.json': '{ "name": "shop-tests", "private": true, "type": "module" }\n',
  'openapi.json': OPEN_API,
  'features/ordering/place-order.feature': 'Feature: Place an order\n',
  'features/catalog/browse.feature': 'Feature: Browse the catalog\n',
  'semantics/init.ts': SHOP_INIT,
  'semantics/actors/customer.actor.ts': CUSTOMER_ACTOR,
  'semantics/actors/merchandiser.actor.ts': MERCHANDISER_ACTOR,
  'semantics/domains/ordering/use-cases.ts': ORDERING_USE_CASES,
  'semantics/messages/inventory.ts': INVENTORY_EVENTS,
};

export const ORDER_PAGE = `import { UI } from '@semantic-cucumber/cucumber';

export const OrderPage = UI.page({
  route: '/orders/:orderId',
  description: 'An order',
  elements: { cancel: UI.components.button('Cancel this order') },
});

export const ShopLayout = UI.layout({ description: 'Every page' });
`;
