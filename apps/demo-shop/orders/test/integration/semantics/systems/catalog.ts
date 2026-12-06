import { Operation, Systems } from '@semantic-cucumber/system';

const readAProduct = Operation.query({
  description: 'Read a product',
  match: { method: 'GET', path: '/products/:sku' },
});

/** The catalog service as orders sees it: where the price of a product on sale is read. */
export const catalog = Systems.ExternalAPI.create({
  backend: 'catalog',
  name: 'products',
  operations: {
    readProduct: readAProduct,
  },
});
