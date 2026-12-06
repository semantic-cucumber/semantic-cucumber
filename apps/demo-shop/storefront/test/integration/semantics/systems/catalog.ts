import { Operation, Systems } from '@semantic-cucumber/system';

const productsInCategory = Operation.query({
  description: 'List the products on sale in a category',
  match: { method: 'GET', path: '/categories/:category/products' },
});

const productBySku = Operation.query({
  description: 'Read a product on sale',
  match: { method: 'GET', path: '/products/:sku' },
});

const createProduct = Operation.command({
  description: 'Record a product',
  match: { method: 'POST', path: '/products' },
});

const repriceProduct = Operation.command({
  description: 'Reprice a product',
  match: { method: 'PUT', path: '/products/:sku/price' },
});

const publishProduct = Operation.command({
  description: 'Publish a product',
  match: { method: 'POST', path: '/products/:sku/publish' },
});

const withdrawProduct = Operation.command({
  description: 'Withdraw a product',
  match: { method: 'POST', path: '/products/:sku/withdraw' },
});

const productReviews = Operation.query({
  description: 'Read the reviews of a product',
  match: { method: 'GET', path: '/products/:sku/reviews' },
});

const postReview = Operation.command({
  description: 'Review a product',
  match: { method: 'POST', path: '/products/:sku/reviews' },
});

export const catalog = Systems.ExternalAPI.create({
  name: 'catalog',
  operations: { productsInCategory, productBySku, createProduct, repriceProduct, publishProduct, withdrawProduct, productReviews, postReview },
});
