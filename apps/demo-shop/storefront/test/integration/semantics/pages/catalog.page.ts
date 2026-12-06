import { UI } from '@semantic-cucumber/cucumber';

export const CatalogPage = UI.page({
  route: '/products',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The catalog',
  elements: {
    products: UI.components.list(UI.by.testId('product-row'), { fields: { name: '.name', price: '.price' }, description: 'The products on sale' }),
    // The photo is an attribute, not a text: the one shown, empty when the drawing shows instead.
    photos: UI.components.list(UI.by.testId('product-row'), {
      data: (row: Element) => ({
        name: row.querySelector('.name')?.textContent?.trim() ?? '',
        photo: row.querySelector('img.product-photo:not([hidden])')?.getAttribute('src') ?? '',
      }),
      description: 'The photos of the products',
    }),
    category: UI.components.dropdown('Category', { description: 'The chosen category' }),
    availability: UI.components.list(UI.by.testId('product-row'), {
      data: (row: Element) => ({
        name: row.querySelector('.name')?.textContent?.trim() ?? '',
        stock: row.querySelector('.badge.out')?.textContent?.trim() ?? 'In stock',
      }),
      description: 'Whether each product is in stock',
    }),
    // The search's own options: a role query would also find the native options of the category select.
    suggestions: UI.components.list(UI.by.css('#catalog-suggestions [role="option"]'), { description: 'The search suggestions' }),
    loadError: UI.components.alert(UI.by.testId('catalog-error'), { description: 'The catalog could not be loaded' }),
    retry: UI.components.button('Retry'),
    search: UI.by.label('Search'),
  },
});
