import { UI } from '@semantic-cucumber/cucumber';

export const CatalogManagementPage = UI.page({
  route: '/admin',
  scope: UI.by.css('main'),
  access: 'restricted',
  description: 'Catalog management',
  elements: {
    panel: UI.components.section(UI.by.testId('catalog-management'), { fields: { heading: 'h2' }, description: 'The management panel' }),
    products: UI.components.list(UI.by.testId('managed-product'), { fields: { name: '.name', state: '.state', price: '.price' }, description: 'The products on the board' }),
    create: UI.components.button('Create the product'),
    sku: UI.by.label('SKU'),
    name: UI.by.label('Name'),
    price: UI.by.label('Price (€)'),
  },
});
