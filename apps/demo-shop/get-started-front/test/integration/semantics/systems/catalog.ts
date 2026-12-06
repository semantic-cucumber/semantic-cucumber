import { Operation, Systems } from '@semantic-cucumber/system';

const productsInCategory = Operation.query({
  description: 'List the products on sale in a category',
  match: { method: 'GET', path: '/categories/:category/products' },
});

export const catalog = Systems.ExternalAPI.create({
  name: 'catalog',
  operations: { productsInCategory },
});
