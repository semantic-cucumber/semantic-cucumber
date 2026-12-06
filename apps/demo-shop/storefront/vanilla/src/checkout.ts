import { h } from './core';
import { cartStore } from './cart-store';
import { openDialog } from './dialog';
import { navigate } from './router';
import { session } from './session';
import { toaster } from './toaster';
import { lineTotal } from '../../common/src/cart';
import { checkoutFailureMessage, placeEachLine } from '../../common/src/checkout';
import { defaultAddressOf, formatAddress, myProfile } from '../../common/src/customers-api';
import { giftWrapCost } from '../../common/src/gift';
import { formatPrice } from '../../common/src/money';
import { placeOrder } from '../../common/src/orders-api';

export function openCheckout(): void {
  const address = h('p', { 'data-testid': 'checkout-address' }, 'Looking up your delivery address…');
  const placeButton = h('button', { type: 'button', class: 'primary' }, 'Place the order') as HTMLButtonElement;
  let closed = false;
  const wrapped = cartStore.giftWrap.get();
  const close = openDialog(
    'Place your order',
    'checkout-title',
    [
      h('ul', { class: 'summary' },
        ...cartStore.lines.get().map((line) => h('li', {}, `${line.quantity} × ${line.name} — ${formatPrice(lineTotal(line))}`)),
        wrapped ? h('li', {}, `Gift wrapping — ${formatPrice(giftWrapCost(cartStore.lines.get(), wrapped))}`) : null,
      ),
      address,
      h('div', { class: 'actions' }, placeButton, h('button', { type: 'button', class: 'secondary', onClick: () => close() }, 'Cancel')),
    ],
    () => {
      closed = true;
    },
  );

  void myProfile(session.token()).then((profile) => {
    if (closed) return;
    if (!profile.ok) {
      address.textContent = 'Your delivery address could not be read.';
      return;
    }
    const found = defaultAddressOf(profile.body);
    address.textContent = found === null ? 'No default address: add one in your account.' : `Delivered to ${formatAddress(found)}`;
  });

  placeButton.addEventListener('click', async () => {
    placeButton.disabled = true;
    const outcome = await placeEachLine(cartStore.lines.get(), (sku, quantity) => placeOrder(session.token(), sku, quantity, wrapped));
    outcome.placed.forEach(({ line }) => cartStore.remove(line.sku));
    placeButton.disabled = false;
    if (outcome.failure !== undefined) {
      toaster.error(checkoutFailureMessage(outcome.failure));
      return;
    }
    cartStore.giftWrap.set(false);
    toaster.success('Order placed');
    close();
    const only = outcome.placed.length === 1 ? outcome.placed[0]!.order.id : null;
    navigate(only === null ? '/orders' : `/orders/${encodeURIComponent(only)}`);
  });
}
