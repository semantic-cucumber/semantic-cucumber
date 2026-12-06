import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { UI, forgetDeclaredPages } from '../../../../src/runtime/front/pages';
import { pathToOpen } from '../../../../src/runtime/front/page/route-params';

afterEach(() => {
  forgetDrivers();
  forgetDeclaredPages();
});

const ProductPage = UI.page({
  route: '/products/:sku',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A product',
  elements: { description: UI.components.element(UI.by.testId('description')), route: UI.components.element(UI.by.testId('route')) },
});

describe('the path a page opens on', () => {
  it('is its route with its parameters, whatever its elements are named', () => {
    expect(pathToOpen(ProductPage, { sku: 'lamp-1' }, { query: { tab: 'reviews' } })).toBe('/products/lamp-1?tab=reviews');
  });

  it('names the page by its description when a parameter is missing, though an element is named description', () => {
    expect(() => pathToOpen(ProductPage, {})).toThrow(`The page "A product" opens on /products/:sku: give its sku, as in open(page, { sku: … }).`);
  });

  it('names the page by its description when a parameter is unknown', () => {
    expect(() => pathToOpen(ProductPage, { sku: 'lamp-1', color: 'red' })).toThrow(
      `The page "A product" opens on /products/:sku, which names no :color. Give it as a query, as in open(page, { sku: … }, { query: { color: … } }).`,
    );
  });
});
