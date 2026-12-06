import { h } from './core';
import { cartStore } from './cart-store';
import { navigate } from './router';
import { toaster } from './toaster';
import { CATEGORIES, offeredCategory, productsIn, type Product } from '../../common/src/catalog-api';
import { formatPrice } from '../../common/src/money';
import { matchingProducts } from '../../common/src/search';
import { productVisual } from './visual';
import { availabilityOf, stockOf, type StockLevel } from '../../common/src/inventory-api';

export function catalog(main: HTMLElement): void {
  let products: readonly Product[] = [];
  let stock: readonly StockLevel[] | null = null;

  const category = h('select', { id: 'catalog-category' }, ...CATEGORIES.map((option) => h('option', { value: option.slug }, option.label))) as HTMLSelectElement;
  category.value = offeredCategory(new URLSearchParams(location.search).get('category'));
  const search = h('input', { id: 'catalog-search', type: 'text', autocomplete: 'off', role: 'combobox', 'aria-controls': 'catalog-suggestions', 'aria-expanded': 'false' }) as HTMLInputElement;
  const searchField = h('div', { class: 'field search' }, h('label', { for: 'catalog-search' }, 'Search'), search);
  const failure = h('div', {});
  const list = h('ul', { class: 'products' });

  const add = (product: Product): void => {
    cartStore.add(product);
    toaster.success('Added to your cart');
  };

  const paintSuggestions = (): void => {
    searchField.querySelector('[role="listbox"]')?.remove();
    const suggestions = matchingProducts(products, search.value);
    search.setAttribute('aria-expanded', String(suggestions.length > 0));
    if (suggestions.length === 0) return;
    searchField.append(
      h('ul', { id: 'catalog-suggestions', role: 'listbox', 'aria-label': 'Suggestions' },
        ...suggestions.map((product) => h('li', { role: 'option', 'aria-selected': 'false', onClick: () => navigate(`/products/${encodeURIComponent(product.sku)}`) }, product.name)),
      ),
    );
  };

  const paintProducts = (): void => {
    list.replaceChildren(
      ...products.map((product) => {
        const { inStock } = availabilityOf(stock, product.sku);
        const page = `/products/${encodeURIComponent(product.sku)}`;
        return h('li', { 'data-testid': 'product-row' },
          h('a', { class: 'photo-link', href: page, tabindex: '-1', 'aria-hidden': 'true' }, productVisual(product, inStock)),
          h('a', { class: 'name', href: page }, product.name),
          h('span', { class: 'price' }, formatPrice(product.price)),
          inStock
            ? h('button', { type: 'button', class: 'secondary', 'aria-label': `Add ${product.name} to cart`, onClick: () => add(product) }, 'Add to cart')
            : h('button', { type: 'button', class: 'secondary', 'aria-label': `Notify me when ${product.name} is back`, onClick: () => navigate(page) }, 'Notify me'),
        );
      }),
    );
  };

  const load = async (): Promise<void> => {
    const result = await productsIn(category.value);
    products = result.ok ? result.body : [];
    stock = null;
    failure.replaceChildren(
      ...(result.ok
        ? []
        : [h('p', { role: 'alert', class: 'error', 'data-testid': 'catalog-error' }, 'The catalog could not be loaded.'), h('button', { type: 'button', class: 'secondary', onClick: () => void load() }, 'Retry')]),
    );
    if (!result.ok) toaster.error('The catalog could not be loaded');
    paintProducts();
    paintSuggestions();
    if (products.length === 0) return;
    const levels = await stockOf(products.map((product) => product.sku));
    stock = levels.ok ? levels.body : null;
    paintProducts();
  };

  category.addEventListener('change', () => void load());
  search.addEventListener('input', paintSuggestions);

  main.replaceChildren(
    h('section', { 'data-testid': 'catalog' },
      h('div', { class: 'page-head' }, h('h2', {}, 'Catalog'), h('p', {}, 'Hand-picked essentials for a desk you enjoy working at.')),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'catalog-category' }, 'Category'), category), searchField),
      failure,
      list,
    ),
  );
  void load();
}
