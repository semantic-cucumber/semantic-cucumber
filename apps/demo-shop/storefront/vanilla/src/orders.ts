import { h } from './core';
import { session } from './session';
import { toaster } from './toaster';
import { orderStatusLabel } from '../../common/src/labels';
import { hideOrder, myOrders, type Order } from '../../common/src/orders-api';

export function orders(main: HTMLElement): void {
  const list = h('ul', { class: 'rows' });
  const section = h('section', { 'data-testid': 'orders' },
    h('div', { class: 'page-head' }, h('h2', {}, 'Your orders'), h('p', {}, 'Follow a parcel, or cancel an order that has not shipped.')),
    list,
  );
  let shown: readonly Order[] = [];

  const hide = async (order: Order): Promise<void> => {
    const result = await hideOrder(session.token(), order.id);
    if (!result.ok) {
      toaster.error('The order could not be hidden');
      return;
    }
    shown = shown.filter((candidate) => candidate.id !== order.id);
    paint();
    toaster.info('Order hidden from your history');
  };

  const paint = (): void => {
    list.replaceChildren(
      ...(shown.length === 0
        ? [h('li', { class: 'empty' }, 'No order yet.')]
        : shown.map((order) =>
            h('li', { 'data-testid': 'order-row' },
              h('a', { class: 'id name', href: `/orders/${encodeURIComponent(order.id)}` }, order.id),
              h('span', { class: 'status' }, orderStatusLabel(order.status)),
              h('button', { type: 'button', class: 'secondary', 'aria-label': `Hide ${order.id} from my history`, onClick: () => void hide(order) }, 'Hide'),
            ),
          )),
    );
  };

  main.replaceChildren(section);
  void myOrders(session.token()).then((result) => {
    if (!result.ok) {
      list.before(h('p', { role: 'alert', class: 'error', 'data-testid': 'orders-error' }, 'Your orders could not be loaded.'));
      return;
    }
    shown = result.body;
    paint();
  });
}
