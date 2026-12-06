import { h } from './core';
import { session } from './session';
import { toaster } from './toaster';
import { CATEGORIES, createProduct, productsIn, publish, reprice, withdraw, type ManagedProduct, type ProductStatus } from '../../common/src/catalog-api';
import { BOARD_COLUMNS, centsFromEuros, eurosFromCents, moveTowards, statusLabel, withProduct } from '../../common/src/catalog-board';
import { formatPrice } from '../../common/src/money';

const SKU_TAKEN = 409;

// catalog lists only what is on sale: the board shows those, and the products created or moved during the visit.
export function management(main: HTMLElement): void {
  let products: readonly ManagedProduct[] = [];
  let dragged: ManagedProduct | null = null;

  const category = h('select', { id: 'management-category' }, ...CATEGORIES.map((option) => h('option', { value: option.slug }, option.label))) as HTMLSelectElement;
  const input = (id: string, label: string) => {
    const field = h('input', { id }) as HTMLInputElement;
    return { field, wrapper: h('div', { class: 'field' }, h('label', { for: id }, label), field) };
  };
  const sku = input('new-sku', 'SKU');
  const name = input('new-name', 'Name');
  const price = input('new-price', 'Price (€)');
  const form = h('form', { class: 'toolbar board-form' }, sku.wrapper, name.wrapper, price.wrapper, h('button', { type: 'submit', class: 'primary' }, 'Create the product'));
  const board = h('div', { class: 'board' });

  const update = (product: ManagedProduct): void => {
    products = withProduct(products, product);
    paint();
  };

  const move = async (product: ManagedProduct, status: ProductStatus): Promise<void> => {
    const call = moveTowards(product.status, status);
    if (call === 'none') return;
    if (call === 'refused') {
      toaster.error('A product cannot go back to draft');
      return;
    }
    const result = await (call === 'publish' ? publish : withdraw)(session.token(), product.sku);
    if (!result.ok) {
      toaster.error('The product could not be moved');
      return;
    }
    update(result.body);
    toaster.success(call === 'publish' ? `${product.name} is on sale` : `${product.name} is withdrawn`);
  };

  const changePrice = async (product: ManagedProduct, typed: string): Promise<void> => {
    const cents = centsFromEuros(typed);
    if (cents === null) {
      toaster.error('The price must be an amount in euros');
      return;
    }
    const result = await reprice(session.token(), product.sku, cents);
    if (!result.ok) {
      toaster.error('The price could not be changed');
      return;
    }
    update(result.body);
    toaster.success(`Price of ${product.name} changed`);
  };

  const card = (product: ManagedProduct): HTMLElement => {
    const onSale = h('input', { type: 'checkbox', 'aria-label': `On sale: ${product.name}`, checked: product.status === 'ON_SALE' }) as HTMLInputElement;
    onSale.addEventListener('change', () => void move(product, onSale.checked ? 'ON_SALE' : 'WITHDRAWN'));
    const priceField = h('input', { class: 'price-field', 'aria-label': `Price of ${product.name}`, value: eurosFromCents(product.price) }) as HTMLInputElement;
    return h('li', { 'data-testid': 'managed-product' },
      h('button', { type: 'button', class: 'grip', draggable: true, 'aria-label': `Move ${product.name}`, onDragstart: () => { dragged = product; } }, '⠿'),
      h('span', { class: 'name' }, product.name),
      h('span', { class: 'state' }, statusLabel(product.status)),
      h('span', { class: 'price' }, formatPrice(product.price)),
      h('label', { class: 'on-sale' }, onSale, ' On sale'),
      priceField,
      h('button', { type: 'button', class: 'secondary', 'aria-label': `Save the price of ${product.name}`, onClick: () => void changePrice(product, priceField.value) }, 'Save'),
    );
  };

  const paint = (): void => {
    board.replaceChildren(
      ...BOARD_COLUMNS.map((column) =>
        h('section', {
          class: 'column',
          'data-testid': `drop-${column.status}`,
          onDragover: (event: DragEvent) => event.preventDefault(),
          onDrop: () => {
            const product = dragged;
            dragged = null;
            if (product !== null) void move(product, column.status);
          },
        },
          h('h3', {}, column.label),
          h('ul', { class: 'managed' }, ...products.filter((product) => product.status === column.status).map(card)),
        ),
      ),
    );
  };

  const load = async (): Promise<void> => {
    const result = await productsIn(category.value);
    if (!result.ok) {
      toaster.error('The catalog could not be loaded');
      return;
    }
    products = result.body.map((product) => ({ ...product, status: 'ON_SALE' as const }));
    paint();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const cents = centsFromEuros(price.field.value);
    if (cents === null) {
      toaster.error('The price must be an amount in euros');
      return;
    }
    const result = await createProduct(session.token(), { sku: sku.field.value, name: name.field.value, category: category.value, price: cents });
    if (!result.ok) {
      toaster.error(result.status === SKU_TAKEN ? 'This SKU is already taken' : 'The product could not be created');
      return;
    }
    update(result.body);
    toaster.success('Product created');
  });
  category.addEventListener('change', () => void load());

  main.replaceChildren(
    h('section', { class: 'card', 'data-testid': 'catalog-management' },
      h('h2', {}, 'Catalog management'),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'management-category' }, 'Category'), category)),
      form,
      board,
    ),
  );
  paint();
  void load();
}
