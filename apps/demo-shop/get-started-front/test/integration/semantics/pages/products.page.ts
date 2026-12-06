import { UI } from '@semantic-cucumber/cucumber';

export const ProductsPage = UI.page({
  route: '/products',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Products',
  elements: {
    products: UI.components.list(UI.by.testId('product-row'), { fields: { name: '.name', price: '.price' }, description: 'The products on sale' }),
  },
});
