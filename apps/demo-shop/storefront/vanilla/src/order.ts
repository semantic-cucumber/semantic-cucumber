import { h } from './core';
import { openDialog } from './dialog';
import { liveTracking } from './live-tracking';
import { session } from './session';
import { toaster } from './toaster';
import { NOT_SHIPPED_YET, orderStatusLabel, shipmentStatusLabel } from '../../common/src/labels';
import { parcelNewsText, type ParcelNews } from '../../common/src/live';
import { productBySku } from '../../common/src/catalog-api';
import { orderedItem, type OrderedItem } from '../../common/src/order-item';
import { visualVariant } from '../../common/src/visual';
import { photo } from './visual';
import { cancelOrder, isCancellable, orderById, type Order } from '../../common/src/orders-api';
import { shipmentOf, type Shipment } from '../../common/src/shipping-api';

const NOT_CANCELLABLE = 409;

/** What was bought: its photo and its name lead to the product page, while catalog still sells it. */
function itemOf(order: Order, item: OrderedItem): HTMLElement {
  const visual = h('div', { class: 'visual', 'data-category': item.category, 'data-variant': visualVariant(order.sku) }, photo(item.photo));
  return h('div', { class: 'order-item', 'data-testid': 'order-item' },
    item.page === null ? visual : h('a', { class: 'photo-link', href: item.page, tabindex: '-1', 'aria-hidden': 'true' }, visual),
    h('div', { class: 'order-item-text' },
      item.page === null ? h('span', { class: 'name' }, item.name) : h('a', { class: 'name', href: item.page }, item.name),
      h('p', { class: 'amount' }, item.amount),
    ),
  );
}

export function order(main: HTMLElement, params: Record<string, string>): () => void {
  const orderId = params['orderId'] ?? '';
  liveTracking.connect(session.token());
  let shown: Order | null = null;
  let shipment: Shipment | null = null;
  let item: OrderedItem | null = null;
  const orderSection = h('section', { class: 'card', 'data-testid': 'order' });
  const shipmentSection = h('section', { class: 'card', 'data-testid': 'shipment' });

  const newsOfThisOrder = (): ParcelNews[] => liveTracking.news.get().filter((news) => news.orderId === orderId);

  const askToCancel = (): void => {
    const close = openDialog('Cancel this order?', 'cancel-title', [
      h('p', {}, 'The stock is released and the payment refunded.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onClick: () => { close(); void cancel(); } }, 'Yes, cancel it'),
        h('button', { type: 'button', class: 'secondary', onClick: () => close() }, 'Keep it'),
      ),
    ], () => {});
  };

  const cancel = async (): Promise<void> => {
    const result = await cancelOrder(session.token(), orderId);
    if (!result.ok) {
      toaster.error(result.status === NOT_CANCELLABLE ? 'This order can no longer be cancelled' : 'The order could not be cancelled, try again');
      return;
    }
    if (shown !== null) shown = { ...shown, status: result.body.status };
    paint();
    toaster.success('Order cancelled');
  };

  const paint = (): void => {
    if (shown === null) return;
    orderSection.replaceChildren(
      h('div', { class: 'order-head' }, h('h2', {}, 'Order ', h('span', { class: 'id' }, shown.id)), h('span', { class: 'status' }, orderStatusLabel(shown.status))),
      ...(item === null ? [] : [itemOf(shown, item)]),
      ...(isCancellable(shown) ? [h('button', { type: 'button', class: 'secondary', onClick: askToCancel }, 'Cancel this order')] : []),
    );
    const news = newsOfThisOrder();
    const latest = news.at(-1);
    const label = latest !== undefined
      ? shipmentStatusLabel(latest.kind === 'shipped' ? 'HANDED_OVER' : 'DELIVERED')
      : shipment === null ? NOT_SHIPPED_YET : shipmentStatusLabel(shipment.status);
    const shipped = news.find((item) => item.kind === 'shipped');
    const tracking = shipped?.kind === 'shipped' ? shipped.trackingNumber : (shipment?.trackingNumber ?? null);
    shipmentSection.replaceChildren(
      h('h3', {}, 'Delivery'),
      h('p', {}, h('span', { class: 'status' }, label), ...(tracking === null ? [] : [' — tracking ', h('span', { class: 'tracking' }, tracking)])),
      h('ul', { class: 'tracking-events' }, ...news.map((item) => h('li', { 'data-testid': 'tracking-event' }, parcelNewsText(item)))),
      liveTracking.isMuted(orderId)
        ? h('p', { class: 'muted', 'data-testid': 'parcel-muted' }, 'You will no longer be told about this parcel')
        : h('button', { type: 'button', class: 'secondary', onClick: stopFollowing }, 'Stop following this parcel'),
    );
  };

  const stopFollowing = (): void => {
    liveTracking.mute(orderId);
    paint();
  };

  main.replaceChildren();
  const token = session.token();
  void Promise.all([orderById(token, orderId), shipmentOf(token, orderId)]).then(([found, parcel]) => {
    if (!found.ok) {
      main.replaceChildren(h('p', { role: 'alert', class: 'error', 'data-testid': 'order-error' }, 'The order could not be loaded.'));
      return;
    }
    shown = found.body;
    shipment = parcel.ok ? parcel.body : null;
    main.replaceChildren(orderSection, shipmentSection);
    paint();
    void productBySku(found.body.sku).then((product) => {
      item = orderedItem(found.body, product.ok ? product.body : null);
      paint();
    });
  });
  return liveTracking.news.subscribe(paint);
}
