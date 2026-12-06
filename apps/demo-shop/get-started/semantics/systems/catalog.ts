import { Operation, Systems } from '@semantic-cucumber/system';

export const catalog = Systems.ExternalAPI.create({
  name: 'catalog',
  operations: {
    readProduct: Operation.query({
      description: 'Read a product',
      match: { method: 'GET', path: '/products/:sku' },
    }),
  },
});
