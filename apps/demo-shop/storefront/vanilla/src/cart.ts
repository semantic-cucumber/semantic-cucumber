import { h } from './core';
import { cartStore } from './cart-store';
import { openCheckout } from './checkout';
import { cartTotal, lineTotal, type CartLine } from '../../common/src/cart';
import { giftWrapCost, totalWithGiftWrap } from '../../common/src/gift';
import { formatPrice } from '../../common/src/money';
import { photo } from './visual';
import { canCheckOut, OFFLINE_NOTICE } from '../../common/src/offline';

type Zone = 'cart' | 'later';

export function cart(main: HTMLElement): () => void {
  cartStore.reload();
  const section = h('section', { 'data-testid': 'cart' });
  let dragged: { sku: string; from: Zone } | null = null;

  const startDragging = (line: CartLine, from: Zone) => (event: DragEvent): void => {
    dragged = { sku: line.sku, from };
    event.dataTransfer?.setData('text/plain', line.sku);
  };

  const dropZone = (zone: Zone, ...children: (Node | null)[]): HTMLElement => {
    const element = h('section', {
      class: zone === 'cart' ? 'cart-zone' : 'cart-zone later',
      'data-testid': zone === 'cart' ? 'cart-zone' : 'later-zone',
      'aria-labelledby': `${zone}-zone-title`,
      onDragover: (event: DragEvent) => {
        event.preventDefault();
        element.classList.add('drop-target');
      },
      onDragleave: () => element.classList.remove('drop-target'),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        element.classList.remove('drop-target');
        const moving = dragged;
        dragged = null;
        if (moving === null || moving.from === zone) return;
        if (zone === 'later') cartStore.saveForLater(moving.sku);
        else cartStore.moveToCart(moving.sku);
      },
    }, ...children);
    return element;
  };

  const cartLine = (line: CartLine): HTMLElement =>
    h('li', { 'data-testid': 'cart-line', draggable: true, 'aria-label': line.name, onDragstart: startDragging(line, 'cart') },
      h('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿'),
      h('span', { class: 'thumb', 'data-initial': line.name.charAt(0), 'aria-hidden': 'true' }, photo(line.image)),
      h('span', { class: 'name' }, line.name),
      h('div', { class: 'stepper' },
        h('button', { type: 'button', 'aria-label': `Decrease ${line.name}`, onClick: () => cartStore.changeQuantity(line.sku, line.quantity - 1) }, '−'),
        h('span', { class: 'quantity' }, line.quantity),
        h('button', { type: 'button', 'aria-label': `Increase ${line.name}`, onClick: () => cartStore.changeQuantity(line.sku, line.quantity + 1) }, '+'),
      ),
      h('span', { class: 'line-total' }, formatPrice(lineTotal(line))),
      h('div', { class: 'line-actions' },
        h('button', { type: 'button', class: 'link-button', 'aria-label': `Save ${line.name} for later`, onClick: () => cartStore.saveForLater(line.sku) }, 'Save for later'),
        h('button', { type: 'button', class: 'link-button', 'aria-label': `Remove ${line.name}`, onClick: () => cartStore.remove(line.sku) }, 'Remove'),
      ),
    );

  const savedLine = (line: CartLine): HTMLElement =>
    h('li', { 'data-testid': 'saved-line', draggable: true, 'aria-label': line.name, onDragstart: startDragging(line, 'later') },
      h('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿'),
      h('span', { class: 'thumb', 'data-initial': line.name.charAt(0), 'aria-hidden': 'true' }, photo(line.image)),
      h('span', { class: 'name' }, line.name),
      h('span', { class: 'quantity-note' }, `Qty ${line.quantity}`),
      h('span', { class: 'line-total' }, formatPrice(lineTotal(line))),
      h('div', { class: 'line-actions' },
        h('button', { type: 'button', class: 'link-button', 'aria-label': `Move ${line.name} to cart`, onClick: () => cartStore.moveToCart(line.sku) }, 'Move to cart'),
        h('button', { type: 'button', class: 'link-button', 'aria-label': `Remove ${line.name} from maybe later`, onClick: () => cartStore.removeSaved(line.sku) }, 'Remove'),
      ),
    );

  const count = (lines: readonly CartLine[]): HTMLElement | null => (lines.length === 0 ? null : h('span', { class: 'count' }, `(${lines.length})`));

  const summary = (lines: readonly CartLine[], wrapped: boolean): HTMLElement =>
    h('aside', { class: 'summary-card' },
      h('h3', {}, 'Summary'),
      h('p', { class: 'summary-row' }, 'Items ', h('span', { 'data-testid': 'cart-subtotal' }, formatPrice(cartTotal(lines)))),
      h('label', { class: 'option' },
        h('input', { type: 'checkbox', checked: wrapped, onChange: (event: Event) => cartStore.giftWrap.set((event.target as HTMLInputElement).checked) }),
        h('span', {}, 'Gift wrapping', h('small', {}, '€4.00 per parcel, wrapped by hand with a card')),
      ),
      wrapped ? h('p', { class: 'summary-row', 'data-testid': 'gift-wrap-cost' }, 'Gift wrapping ', h('span', { class: 'cost' }, formatPrice(giftWrapCost(lines, wrapped)))) : null,
      h('p', { class: 'note' }, 'Delivery is free from €50. Taxes included.'),
      h('p', { 'data-testid': 'cart-total' }, 'Total ', h('span', { class: 'amount' }, formatPrice(totalWithGiftWrap(lines, wrapped)))),
      navigator.onLine ? null : h('p', { class: 'offline-notice', role: 'status', 'data-testid': 'offline-notice' }, OFFLINE_NOTICE),
      h('button', { type: 'button', class: 'primary', disabled: !canCheckOut(lines.length, navigator.onLine), onClick: openCheckout }, 'Check out'),
    );

  const paint = (): void => {
    const lines = cartStore.lines.get();
    const saved = cartStore.saved.get();
    section.replaceChildren(
      h('div', { class: 'page-head' }, h('h2', {}, 'Cart')),
      lines.length === 0 && saved.length === 0
        ? h('section', { class: 'card notice-empty' },
            h('p', { class: 'empty', 'data-testid': 'cart-empty' }, 'Your cart is empty.'),
            h('a', { class: 'cta', href: '/products' }, 'Find something you like'),
          )
        : h('div', { class: 'cart-layout' },
            h('div', { class: 'cart-sections' },
              dropZone('cart',
                h('h3', { id: 'cart-zone-title' }, 'Your cart ', count(lines)),
                lines.length === 0
                  ? h('p', { class: 'empty-zone', 'data-testid': 'cart-empty' }, 'Your cart is empty. Drag an item here to buy it now.')
                  : h('ul', { class: 'cart-lines' }, ...lines.map(cartLine)),
              ),
              dropZone('later',
                h('h3', { id: 'later-zone-title' }, 'Maybe later ', count(saved)),
                h('p', { class: 'zone-hint' }, 'Not now? Drag an item here: it stays aside and does not count in the total.'),
                saved.length === 0 ? null : h('ul', { class: 'cart-lines' }, ...saved.map(savedLine)),
              ),
            ),
            summary(lines, cartStore.giftWrap.get()),
          ),
    );
  };
  paint();
  main.replaceChildren(section);
  addEventListener('online', paint);
  addEventListener('offline', paint);
  const unsubscribes = [
    cartStore.lines.subscribe(paint),
    cartStore.saved.subscribe(paint),
    cartStore.giftWrap.subscribe(paint),
    () => removeEventListener('online', paint),
    () => removeEventListener('offline', paint),
  ];
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}
